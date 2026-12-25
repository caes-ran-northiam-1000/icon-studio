use crate::model::{Fill, IconDocument, Layer};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{fs, io::Write, path::{Path, PathBuf}};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum RenderError {
    #[error("Could not parse the generated SVG: {0}")]
    Svg(String),
    #[error("Could not allocate an image at the requested size")]
    ImageAllocation,
    #[error("PNG encoding failed: {0}")]
    Png(String),
    #[error("Unsupported export format: {0}")]
    Format(String),
    #[error("File operation failed: {0}")]
    Io(#[from] std::io::Error),
}

fn esc(input: &str) -> String {
    input.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
        .replace('"', "&quot;").replace("'", "&apos;")
}
fn alpha(color: &str) -> (String, f32) {
    let c = color.trim_start_matches('#');
    if c.len() == 8 {
        (format!("#{}", &c[..6]), u8::from_str_radix(&c[6..8], 16).unwrap_or(255) as f32 / 255.0)
    } else { (format!("#{c}"), 1.0) }
}
fn fill_def(fill: &Fill, id: &str) -> String {
    if let Some(gradient) = &fill.gradient {
        let angle = gradient.angle.to_radians();
        let dx = angle.cos() * 50.0;
        let dy = angle.sin() * 50.0;
        let mut stops = String::new();
        for stop in &gradient.stops {
            let (color, opacity) = alpha(&stop.color);
            stops.push_str(&format!("<stop offset=\"{:.3}%\" stop-color=\"{}\" stop-opacity=\"{:.4}\"/>",
                stop.position.clamp(0.0, 1.0) * 100.0, color, opacity));
        }
        format!("<linearGradient id=\"{id}\" x1=\"{:.2}%\" y1=\"{:.2}%\" x2=\"{:.2}%\" y2=\"{:.2}%\">{stops}</linearGradient>",
            50.0 - dx, 50.0 - dy, 50.0 + dx, 50.0 + dy)
    } else { String::new() }
}
fn fill_paint(fill: &Fill, id: &str) -> (String, f32) {
    if fill.gradient.is_some() { (format!("url(#{id})"), 1.0) } else {
        let (c, a) = alpha(&fill.color); (c, a)
    }
}

fn shape_path(shape: &str, x: f32, y: f32, w: f32, h: f32) -> String {
    let cx = x + w / 2.0;
    let cy = y + h / 2.0;
    match shape {
        "none" => String::new(),
        "square" => format!("M{x},{y} h{w} v{h} h-{} Z", w),
        "circle" => format!("M{cx},{} a{},{} 0 1,0 0,{} a{},{} 0 1,0 0,-{}", y, w/2.0, h/2.0, h, w/2.0, h/2.0, h),
        "diamond" => format!("M{cx},{y} L{},{} L{cx},{} L{x},{cy} Z", x+w, cy, y+h),
        "hexagon" => format!("M{},{} L{},{} L{},{} L{},{} L{},{} L{},{} Z",
            cx,y,x+w,y+h*0.25,x+w,y+h*0.75,cx,y+h,x,y+h*0.75,x,y+h*0.25),
        "star" | "badge" | "squircle" => {
            let points: usize = if shape == "star" { 10 } else if shape == "badge" { 96 } else { 128 };
            let mut d = String::new();
            for i in 0..points {
                let a = -std::f32::consts::FRAC_PI_2 + i as f32 * std::f32::consts::TAU / points as f32;
                let (rx, ry) = if shape == "star" && i % 2 == 1 { (w*0.25,h*0.25) } else { (w*0.5,h*0.5) };
                let (px, py) = if shape == "squircle" {
                    (a.cos().signum()*a.cos().abs().powf(0.4), a.sin().signum()*a.sin().abs().powf(0.4))
                } else {
                    let r = if shape == "badge" { (1.0+0.06*(12.0*a).cos())/1.06 } else { 1.0 };
                    (r*a.cos(), r*a.sin())
                };
                d.push_str(&format!("{}{},{}", if i==0 {"M"} else {"L"}, cx+rx*px, cy+ry*py));
            }
            d.push_str(" Z"); d
        }
        _ => {
            let r = w.min(h) * 0.22;
            format!("M{},{} H{} Q{},{} {},{} V{} Q{},{} {},{} H{} Q{},{} {},{} V{} Q{},{} {},{} Z",
                x+r,y,x+w-r,x+w,y,x+w,y+r,y+h-r,x+w,y+h,x+w-r,y+h,x+r,x,y+h,x,y+h-r,y+r)
        }
    }
}

fn safe_relative(root: &Path, relative: &str) -> Option<PathBuf> {
    let path = Path::new(relative);
    if path.is_absolute() || path.components().any(|part| matches!(part, std::path::Component::ParentDir)) {
        return None;
    }
    let base = root.canonicalize().ok()?;
    let candidate = root.join(path).canonicalize().ok()?;
    if candidate.starts_with(base) && candidate.is_file() { Some(candidate) } else { None }
}

fn resolve_asset(raw: &str, asset_root: Option<&Path>, resource_root: Option<&Path>) -> Option<PathBuf> {
    if let Some(relative) = raw.strip_prefix("@symbols/") {
        return safe_relative(&resource_root?.join("data/symbols"), relative);
    }
    if let Some(relative) = raw.strip_prefix("@bundled/") {
        return safe_relative(&resource_root?.join("assets"), relative);
    }
    let path = Path::new(raw);
    if path.is_absolute() { return path.is_file().then(|| path.to_path_buf()); }
    safe_relative(asset_root?, raw)
}

fn data_image(raw: &str, asset_root: Option<&Path>, resource_root: Option<&Path>) -> Option<String> {
    let path = resolve_asset(raw, asset_root, resource_root)?;
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    let mime = match extension.as_str() {
        "svg" => "image/svg+xml", "png" => "image/png", "jpg" | "jpeg" => "image/jpeg",
        "bmp" => "image/bmp", "ico" => "image/x-icon", _ => return None,
    };
    let bytes = fs::read(path).ok()?;
    if bytes.len() > 5 * 1024 * 1024 { return None; }
    if extension == "svg" {
        let source = String::from_utf8(bytes.clone()).ok()?;
        let lower = source.to_ascii_lowercase();
        let forbidden = ["<script","foreignobject","javascript:","<!doctype","<!entity","file://",
            "onload=","onerror=","href=\"http","href='http","url(http","@import"];
        if forbidden.iter().any(|needle| lower.contains(needle)) { return None; }
    }
    Some(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}

fn layer_svg(layer: &Layer, size: f32, index: usize, asset_root: Option<&Path>, resource_root: Option<&Path>) -> String {
    if !layer.visible || layer.opacity <= 0.0 { return String::new(); }
    let pad = layer.base.padding.amount.clamp(0.0, 0.45) * size;
    let x = pad; let y = pad; let w = size - pad*2.0; let h = size - pad*2.0;
    let path = shape_path(&layer.base.shape, x, y, w, h);
    let id = format!("gradient-{index}");
    let mut body = String::new();
    if !path.is_empty() {
        let (paint, opacity) = fill_paint(&layer.base.fill, &id);
        let border = if layer.base.border.width > 0.0 {
            let (color, a) = alpha(&layer.base.border.color);
            format!(" stroke=\"{color}\" stroke-opacity=\"{a:.4}\" stroke-width=\"{}\"", layer.base.border.width*size)
        } else { String::new() };
        let filter = if layer.effects.shadow.enabled { " filter=\"url(#soft-shadow)\"".to_owned() } else { String::new() };
        body.push_str(&format!("<path d=\"{path}\" fill=\"{paint}\" fill-opacity=\"{opacity:.4}\"{border}{filter}/>"));
    }
    let overlay = &layer.overlay;
    let overlay_size = w.min(h)*overlay.scale.clamp(0.05,1.0);
    let cx = size/2.0+overlay.offset_x*size;
    let cy = size/2.0+overlay.offset_y*size;
    let color = alpha(&overlay.color);
    let op = overlay.opacity.clamp(0.0,1.0)*color.1;
    match overlay.kind.as_str() {
        "text" => body.push_str(&format!("<text x=\"{cx}\" y=\"{}\" text-anchor=\"middle\" dominant-baseline=\"central\" font-family=\"{}\" font-size=\"{}\" font-weight=\"{}\" fill=\"{}\" fill-opacity=\"{op:.4}\">{}</text>",
            cy+overlay_size*0.34,esc(&overlay.font_family),overlay_size*0.85,if overlay.bold {"700"} else {"400"},color.0,esc(&overlay.text))),
        "glyph" => body.push_str(&format!("<text x=\"{cx}\" y=\"{}\" text-anchor=\"middle\" dominant-baseline=\"central\" font-family=\"sans-serif\" font-size=\"{}\" fill=\"{}\" fill-opacity=\"{op:.4}\">{}</text>",
            cy+overlay_size*0.34,overlay_size*0.9,color.0,esc(&overlay.glyph))),
        "symbol" => {
            let s=overlay_size*0.32;
            let d=match overlay.symbol.as_str(){
                "check"=>format!("M{},{} l{},{} l{},{}",cx-s,cy,s*0.55,s*0.55,s*1.15,-s*1.1),
                "plus"=>format!("M{},{} h{} M{},{} v{}",cx-s,cy,s*2.0,cx,cy-s,s*2.0),
                "minus"=>format!("M{},{} h{}",cx-s,cy,s*2.0),
                "cross"=>format!("M{},{} l{},{} M{},{} l{},{}",cx-s,cy-s,s*2.0,s*2.0,cx+s,cy-s,-s*2.0,s*2.0),
                "dot"=>String::new(),
                _=>format!("M{cx},{} L{},{} L{cx},{} L{},{} Z",cy-s,cx+s,cy,cy+s,cx-s),
            };
            if overlay.symbol=="dot" {
                body.push_str(&format!("<circle cx=\"{cx}\" cy=\"{cy}\" r=\"{s}\" fill=\"{}\" fill-opacity=\"{op:.4}\"/>",color.0));
            } else {
                body.push_str(&format!("<path d=\"{d}\" fill=\"none\" stroke=\"{}\" stroke-opacity=\"{op:.4}\" stroke-width=\"{}\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>",color.0,(s*0.25).max(1.0)));
            }
        },
        "file" => if let Some(uri)=data_image(&overlay.file_path,asset_root,resource_root) {
            body.push_str(&format!("<image x=\"{}\" y=\"{}\" width=\"{overlay_size}\" height=\"{overlay_size}\" href=\"{uri}\" preserveAspectRatio=\"xMidYMid meet\" opacity=\"{op:.4}\"/>",cx-overlay_size/2.0,cy-overlay_size/2.0));
        },
        _=>{}
    }
    let t=&layer.effects.transform;
    let tx=size/2.0+t.offset_x*size;
    let ty=size/2.0+t.offset_y*size;
    format!("<g opacity=\"{:.4}\" transform=\"translate({tx} {ty}) rotate({}) scale({}) translate({} {})\">{body}</g>",
        layer.opacity.clamp(0.0,1.0),t.rotation,t.scale,-size/2.0,-size/2.0)
}

pub fn render_svg(document:&IconDocument,asset_root:Option<&Path>,resource_root:Option<&Path>)->String{
    let size=document.document.canvas_size as f32;
    let mut defs=String::from("<filter id=\"soft-shadow\" x=\"-50%\" y=\"-50%\" width=\"200%\" height=\"200%\"><feGaussianBlur stdDeviation=\"8\" result=\"blur\"/><feOffset dx=\"0\" dy=\"4\"/><feComponentTransfer><feFuncA type=\"linear\" slope=\"0.35\"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in=\"SourceGraphic\"/></feMerge></filter>");
    if let Some(bg)=&document.document.background{defs.push_str(&fill_def(bg,"background-gradient"));}
    for(i,layer)in document.layers.iter().enumerate(){if layer.base.fill.gradient.is_some(){defs.push_str(&fill_def(&layer.base.fill,&format!("gradient-{i}")));}}
    let mut content=String::new();
    if let Some(bg)=&document.document.background{
        let(paint,opacity)=fill_paint(bg,"background-gradient");
        content.push_str(&format!("<rect width=\"100%\" height=\"100%\" fill=\"{paint}\" fill-opacity=\"{opacity:.4}\"/>"));
    }
    for(i,layer)in document.layers.iter().enumerate(){content.push_str(&layer_svg(layer,size,i,asset_root,resource_root));}
    format!("<?xml version=\"1.0\" encoding=\"UTF-8\"?><svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"{size}\" height=\"{size}\" viewBox=\"0 0 {size} {size}\"><title>{}</title><defs>{defs}</defs>{content}</svg>",
        esc(&document.document.name))
}

pub fn render_png(document:&IconDocument,size:u32,asset_root:Option<&Path>,resource_root:Option<&Path>)->Result<Vec<u8>,RenderError>{
    if !(16..=4096).contains(&size){return Err(RenderError::Format("PNG size must be between 16 and 4096 pixels".into()));}
    let svg=render_svg(document,asset_root,resource_root);
    let tree=resvg::usvg::Tree::from_str(&svg,&resvg::usvg::Options::default()).map_err(|e|RenderError::Svg(e.to_string()))?;
    let mut pixmap=tiny_skia::Pixmap::new(size,size).ok_or(RenderError::ImageAllocation)?;
    let transform=tiny_skia::Transform::from_scale(size as f32/document.document.canvas_size as f32,size as f32/document.document.canvas_size as f32);
    resvg::render(&tree,transform,&mut pixmap.as_mut());
    pixmap.encode_png().map_err(|e|RenderError::Png(e.to_string()))
}

pub fn write_export(document:&IconDocument,path:&Path,format:&str,size:u32,asset_root:Option<&Path>,resource_root:Option<&Path>)->Result<(),RenderError>{
    let bytes=match format.to_ascii_lowercase().as_str(){
        "svg"=>render_svg(document,asset_root,resource_root).into_bytes(),
        "png"=>render_png(document,size,asset_root,resource_root)?,
        "ico"=>build_ico(render_png(document,size.min(256),asset_root,resource_root)?,size.min(256))?,
        "icns"=>build_icns(render_png(document,size,asset_root,resource_root)?,size)?,
        other=>return Err(RenderError::Format(other.to_owned()))
    };
    let parent=path.parent().unwrap_or_else(||Path::new("."));
    fs::create_dir_all(parent)?;
    let mut temporary=tempfile::NamedTempFile::new_in(parent)?;
    temporary.write_all(&bytes)?;
    temporary.as_file().sync_all()?;
    temporary.persist(path).map_err(|error|error.error)?;
    Ok(())
}

fn build_ico(png:Vec<u8>,size:u32)->Result<Vec<u8>,RenderError>{
    if !(16..=256).contains(&size){return Err(RenderError::Format("ICO size must be 16..256".into()));}
    let dim=if size==256{0}else{size as u8};
    let mut out=Vec::with_capacity(22+png.len());
    out.extend_from_slice(&[0,0,1,0,1,0,dim,dim,0,0,1,0,32,0]);
    out.extend_from_slice(&(png.len() as u32).to_le_bytes());out.extend_from_slice(&22u32.to_le_bytes());out.extend_from_slice(&png);Ok(out)
}
fn build_icns(png:Vec<u8>,size:u32)->Result<Vec<u8>,RenderError>{
    let kind:&[u8;4]=match size{16=>b"icp4",32=>b"icp5",64=>b"icp6",128=>b"ic07",256=>b"ic08",512=>b"ic09",1024=>b"ic10",_=>return Err(RenderError::Format("Unsupported ICNS size".into()))};
    let len=(8+png.len())as u32;let mut chunk=Vec::with_capacity(len as usize);
    chunk.extend_from_slice(kind);chunk.extend_from_slice(&len.to_be_bytes());chunk.extend_from_slice(&png);
    let total=(8+chunk.len())as u32;let mut out=Vec::with_capacity(total as usize);
    out.extend_from_slice(b"icns");out.extend_from_slice(&total.to_be_bytes());out.extend_from_slice(&chunk);Ok(out)
}

#[cfg(test)]
mod tests{
    use super::*;use crate::model::IconDocument;
    #[test]fn svg_render_preserves_document_metadata(){let svg=render_svg(&IconDocument::starter(),None,None);assert!(svg.starts_with("<?xml"));assert!(svg.contains("<linearGradient"));assert!(svg.contains("<path"));assert!(svg.contains("New Icon"));}
    #[test]fn ico_and_icns_headers_are_correct(){let ico=build_ico(vec![1,2,3],256).unwrap();assert_eq!(&ico[0..6],&[0,0,1,0,1,0]);assert_eq!(&ico[6..8],&[0,0]);let icns=build_icns(vec![1,2,3],512).unwrap();assert_eq!(&icns[0..4],b"icns");assert_eq!(&icns[8..12],b"ic09");}
}