use crate::model::{Fill, Group, IconDocument, Layer};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    collections::HashSet,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{Arc, OnceLock},
};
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
    let raw = color.trim_start_matches('#');
    let expanded;
    let value = if raw.len() == 3 {
        expanded = raw.chars().flat_map(|c| [c, c]).collect::<String>();
        expanded.as_str()
    } else { raw };
    if value.len() == 8 {
        (format!("#{}", &value[..6]), u8::from_str_radix(&value[6..8], 16).unwrap_or(255) as f32 / 255.0)
    } else { (format!("#{value}"), 1.0) }
}

fn fill_def(fill: &Fill, id: &str) -> String {
    let Some(gradient) = &fill.gradient else { return String::new(); };
    let mut stops = String::new();
    for stop in &gradient.stops {
        let (color, opacity) = alpha(&stop.color);
        stops.push_str(&format!(
            "<stop offset=\"{:.3}%\" stop-color=\"{}\" stop-opacity=\"{:.4}\"/>",
            stop.position.clamp(0.0, 1.0) * 100.0, color, opacity
        ));
    }
    if gradient.kind == "radial" {
        format!(
            "<radialGradient id=\"{id}\" cx=\"{:.3}%\" cy=\"{:.3}%\" r=\"{:.3}%\">{stops}</radialGradient>",
            gradient.center_x * 100.0, gradient.center_y * 100.0, gradient.radius * 100.0
        )
    } else {
        let angle = gradient.angle.to_radians();
        let dx = angle.cos() * 50.0;
        let dy = angle.sin() * 50.0;
        format!(
            "<linearGradient id=\"{id}\" x1=\"{:.2}%\" y1=\"{:.2}%\" x2=\"{:.2}%\" y2=\"{:.2}%\">{stops}</linearGradient>",
            50.0 - dx, 50.0 - dy, 50.0 + dx, 50.0 + dy
        )
    }
}

fn fill_paint(fill: &Fill, id: &str) -> (String, f32) {
    if fill.gradient.is_some() { (format!("url(#{id})"), 1.0) }
    else { let (color, opacity) = alpha(&fill.color); (color, opacity) }
}

fn shape_path(shape: &str, custom_path: &str, x: f32, y: f32, w: f32, h: f32) -> String {
    let cx = x + w / 2.0;
    let cy = y + h / 2.0;
    match shape {
        "none" => String::new(),
        "path" => custom_path.to_owned(),
        "square" => format!("M{x},{y} h{w} v{h} h-{} Z", w),
        "circle" => format!("M{cx},{} a{},{} 0 1,0 0,{} a{},{} 0 1,0 0,-{}", y, w/2.0, h/2.0, h, w/2.0, h/2.0, h),
        "diamond" => format!("M{cx},{y} L{},{} L{cx},{} L{x},{cy} Z", x+w, cy, y+h),
        "hexagon" => {
            let mut d=String::new();
            for index in 0..6 {
                let angle=(-90.0_f32+index as f32*60.0).to_radians();
                d.push_str(&format!("{}{},{}",if index==0{"M"}else{"L"},cx+(w/2.0)*angle.cos(),cy+(h/2.0)*angle.sin()));
            }
            d.push_str(" Z");
            d
        },
        "star" | "badge" | "squircle" => {
            let points: usize = if shape == "star" { 10 } else if shape == "badge" { 144 } else { 180 };
            let mut d = String::new();
            for i in 0..points {
                let a = -std::f32::consts::FRAC_PI_2 + i as f32 * std::f32::consts::TAU / points as f32;
                let (rx, ry) = if shape == "star" && i % 2 == 1 { (w*0.25,h*0.25) } else { (w*0.5,h*0.5) };
                let (px, py) = if shape == "squircle" {
                    (a.cos().signum()*a.cos().abs().powf(0.4), a.sin().signum()*a.sin().abs().powf(0.4))
                } else {
                    let radius = if shape == "badge" { (1.0+0.06*(12.0*a).cos())/1.06 } else { 1.0 };
                    (radius*a.cos(), radius*a.sin())
                };
                d.push_str(&format!("{}{},{}", if i==0 {"M"} else {"L"}, cx+rx*px, cy+ry*py));
            }
            d.push_str(" Z");
            d
        }
        _ => {
            let radius = w.min(h) * 0.22;
            format!("M{},{} H{} Q{},{} {},{} V{} Q{},{} {},{} H{} Q{},{} {},{} V{} Q{},{} {},{} Z",
                x+radius,y,
                x+w-radius,
                x+w,y,x+w,y+radius,
                y+h-radius,
                x+w,y+h,x+w-radius,y+h,
                x+radius,
                x,y+h,x,y+h-radius,
                y+radius,
                x,y,x+radius,y)
        }
    }
}

fn safe_relative(root: &Path, relative: &str) -> Option<PathBuf> {
    let path = Path::new(relative);
    if path.is_absolute() || path.components().any(|part| matches!(part, std::path::Component::ParentDir)) { return None; }
    let base = root.canonicalize().ok()?;
    let candidate = root.join(path).canonicalize().ok()?;
    if candidate.starts_with(base) && candidate.is_file() { Some(candidate) } else { None }
}

pub(crate) fn resolve_asset(raw: &str, asset_root: Option<&Path>, resource_root: Option<&Path>) -> Option<PathBuf> {
    if let Some(relative) = raw.strip_prefix("@symbols/") {
        return safe_relative(&resource_root?.join("data/symbols"), relative);
    }
    if let Some(relative) = raw.strip_prefix("@bundled/") {
        return safe_relative(&resource_root?.join("assets"), relative);
    }
    // Project files may be untrusted. Never read arbitrary absolute paths from
    // a document; all user assets must resolve beneath the app-managed asset root.
    safe_relative(asset_root?, raw)
}

pub(crate) fn data_image(raw: &str, asset_root: Option<&Path>, resource_root: Option<&Path>) -> Option<String> {
    let path = resolve_asset(raw, asset_root, resource_root)?;
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    let mime = match extension.as_str() {
        "svg" => "image/svg+xml", "png" => "image/png", "jpg" | "jpeg" => "image/jpeg",
        "bmp" => "image/bmp", "ico" => "image/x-icon", _ => return None,
    };
    let bytes = fs::read(path).ok()?;
    if bytes.len() > 5 * 1024 * 1024 { return None; }
    if extension == "svg" {
        let source = std::str::from_utf8(&bytes).ok()?;
        crate::svg_sanitizer::validate_svg(source,5*1024*1024).ok()?;
    }
    Some(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}

fn layer_svg(layer: &Layer, size: f32, index: usize, asset_root: Option<&Path>, resource_root: Option<&Path>) -> String {
    if !layer.visible || layer.opacity <= 0.0 { return String::new(); }
    let pad = layer.base.padding.amount.clamp(0.0, 0.45) * size;
    let x = pad; let y = pad; let w = size - pad*2.0; let h = size - pad*2.0;
    let path = shape_path(&layer.base.shape, &layer.base.custom_path, x, y, w, h);
    let id = format!("gradient-{index}");
    let mut body = String::new();
    if !path.is_empty() {
        let (paint, opacity) = fill_paint(&layer.base.fill, &id);
        let border = if layer.base.border.width > 0.0 {
            let (color, alpha) = alpha(&layer.base.border.color);
            let dash = if layer.base.border.dash_array.trim().is_empty() { String::new() }
                else { format!(" stroke-dasharray=\"{}\"", layer.base.border.dash_array) };
            format!(
                " stroke=\"{color}\" stroke-opacity=\"{alpha:.4}\" stroke-width=\"{}\" stroke-linecap=\"{}\" stroke-linejoin=\"{}\" stroke-miterlimit=\"{}\"{dash}",
                layer.base.border.width*size, layer.base.border.line_cap, layer.base.border.line_join, layer.base.border.miter_limit.clamp(1.0,20.0)
            )
        } else { String::new() };
        let filter = if layer.effects.shadow.enabled { format!(" filter=\"url(#shadow-{index})\"") } else { String::new() };
        let clip = if layer.base.clip_path.is_empty() { String::new() } else {
            format!("<clipPath id=\"clip-{index}\"><path d=\"{}\" clip-rule=\"evenodd\"/></clipPath>", esc(&layer.base.clip_path))
        };
        let clip_attr = if clip.is_empty() { String::new() } else { format!(" clip-path=\"url(#clip-{index})\"") };
        body.push_str(&clip);
        body.push_str(&format!("<path d=\"{path}\" fill=\"{paint}\" fill-rule=\"evenodd\" fill-opacity=\"{opacity:.4}\"{border}{filter}{clip_attr}/>"));
    }
    let overlay = &layer.overlay;
    let overlay_size = w.min(h)*overlay.scale.clamp(0.05,1.0);
    let cx = size/2.0+overlay.offset_x*size;
    let cy = size/2.0+overlay.offset_y*size;
    let color = alpha(&overlay.color);
    let opacity = overlay.opacity.clamp(0.0,1.0)*color.1;
    match overlay.kind.as_str() {
        "text" => {
            let anchor = match overlay.alignment.as_str() { "left" => "start", "right" => "end", _ => "middle" };
            let weight = if overlay.bold { overlay.font_weight.max(600) } else { overlay.font_weight.min(500) };
            let font_size = overlay.font_size * overlay.scale / 0.5;
            body.push_str(&format!(
                "<text x=\"{cx}\" y=\"{}\" text-anchor=\"{anchor}\" dominant-baseline=\"central\" font-family=\"{}\" font-size=\"{font_size}\" font-weight=\"{weight}\" font-style=\"{}\" letter-spacing=\"{}\" fill=\"{}\" fill-opacity=\"{opacity:.4}\">{}</text>",
                cy+font_size*0.34, esc(&overlay.font_family), if overlay.italic {"italic"} else {"normal"},
                overlay.letter_spacing, color.0, esc(&overlay.text)
            ));
        }
        "glyph" => body.push_str(&format!(
            "<text x=\"{cx}\" y=\"{}\" text-anchor=\"middle\" dominant-baseline=\"central\" font-family=\"sans-serif\" font-size=\"{}\" fill=\"{}\" fill-opacity=\"{opacity:.4}\">{}</text>",
            cy+overlay_size*0.34, overlay_size*0.9, color.0, esc(&overlay.glyph)
        )),
        "symbol" => {
            let s=overlay_size*0.32;
            let d=match overlay.symbol.as_str(){
                "check"=>format!("M{},{} l{},{} l{},{}",cx-s,cy,s*0.55,s*0.55,s*1.15,-s*1.1),
                "plus"=>format!("M{},{} h{} M{},{} v{}",cx-s,cy,s*2.0,cx,cy-s,s*2.0),
                "minus"=>format!("M{},{} h{}",cx-s,cy,s*2.0),
                "cross"=>format!("M{},{} l{},{} M{},{} l{},{}",cx-s,cy-s,s*2.0,s*2.0,cx+s,cy-s,-s*2.0,s*2.0),
                "dot"=>String::new(),
                _=>format!("M{cx},{} L{},{} L{cx},{} L{},{} Z",cy-s,cx+s,cy,cy+s,cx-s,cy),
            };
            if overlay.symbol=="dot" {
                body.push_str(&format!("<circle cx=\"{cx}\" cy=\"{cy}\" r=\"{s}\" fill=\"{}\" fill-opacity=\"{opacity:.4}\"/>",color.0));
            } else if overlay.symbol=="sparkle" {
                body.push_str(&format!("<path d=\"M{cx},{} Q{cx},{cy} {},{cy} Q{cx},{cy} {cx},{} Q{cx},{cy} {},{cy} Q{cx},{cy} {cx},{} Z\" fill=\"{}\" fill-opacity=\"{opacity:.4}\"/>",
                    cy-s,cx+s,cy+s,cx-s,cy-s,color.0));
            } else {
                body.push_str(&format!("<path d=\"{d}\" fill=\"none\" stroke=\"{}\" stroke-opacity=\"{opacity:.4}\" stroke-width=\"{}\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>",color.0,(s*0.25).max(1.0)));
            }
        },
        "file" => if let Some(uri)=data_image(&overlay.file_path,asset_root,resource_root) {
            body.push_str(&format!("<image x=\"{}\" y=\"{}\" width=\"{overlay_size}\" height=\"{overlay_size}\" href=\"{uri}\" preserveAspectRatio=\"xMidYMid meet\" opacity=\"{opacity:.4}\"/>",cx-overlay_size/2.0,cy-overlay_size/2.0));
        },
        _=>{}
    }
    let t=&layer.effects.transform;
    let tx=size/2.0+t.offset_x*size;
    let ty=size/2.0+t.offset_y*size;
    format!("<g opacity=\"{:.4}\" transform=\"translate({tx} {ty}) rotate({}) scale({}) translate({} {})\">{body}</g>",
        layer.opacity.clamp(0.0,1.0),t.rotation,t.scale,-size/2.0,-size/2.0)
}

fn group_start(group: &Group, size: f32) -> String {
    if !group.visible || group.opacity <= 0.0 { return String::new(); }
    let t=&group.transform;
    let x=size/2.0+t.offset_x*size;
    let y=size/2.0+t.offset_y*size;
    format!(
        "<g opacity=\"{}\" transform=\"translate({x} {y}) rotate({}) scale({}) translate({} {})\">",
        group.opacity.clamp(0.0,1.0), t.rotation, t.scale, -size/2.0, -size/2.0
    )
}

pub fn render_svg(document:&IconDocument,asset_root:Option<&Path>,resource_root:Option<&Path>)->String{
    let size=document.document.canvas_size as f32;
    let mut defs=String::new();
    if let Some(bg)=&document.document.background{defs.push_str(&fill_def(bg,"background-gradient"));}
    for(i,layer)in document.layers.iter().enumerate(){
        if layer.base.fill.gradient.is_some(){defs.push_str(&fill_def(&layer.base.fill,&format!("gradient-{i}")));}
        if layer.effects.shadow.enabled {
            let (shadow_color,shadow_alpha)=alpha(&layer.effects.shadow.color);
            let shadow_opacity=layer.effects.shadow.opacity.clamp(0.0,1.0)*shadow_alpha;
            let sigma=(layer.effects.shadow.blur*size*0.15).max(0.1);
            let dx=layer.effects.shadow.offset_x*size;
            let dy=layer.effects.shadow.offset_y*size;
            defs.push_str(&format!(
                "<filter id=\"shadow-{i}\" x=\"-100%\" y=\"-100%\" width=\"300%\" height=\"300%\"><feGaussianBlur in=\"SourceAlpha\" stdDeviation=\"{sigma}\" result=\"blur\"/><feOffset in=\"blur\" dx=\"{dx}\" dy=\"{dy}\" result=\"offset-blur\"/><feFlood flood-color=\"{shadow_color}\" flood-opacity=\"{shadow_opacity:.4}\" result=\"shadow-color\"/><feComposite in=\"shadow-color\" in2=\"offset-blur\" operator=\"in\" result=\"shadow\"/><feMerge><feMergeNode in=\"shadow\"/><feMergeNode in=\"SourceGraphic\"/></feMerge></filter>"
            ));
        }
    }
    let mut content=String::new();
    if let Some(bg)=&document.document.background{
        let(paint,opacity)=fill_paint(bg,"background-gradient");
        content.push_str(&format!("<rect width=\"100%\" height=\"100%\" fill=\"{paint}\" fill-opacity=\"{opacity:.4}\"/>"));
    }
    let mut rendered_groups=HashSet::new();
    for(index,layer)in document.layers.iter().enumerate(){
        if let Some(group_id)=&layer.group_id{
            if !rendered_groups.insert(group_id.as_str()){continue;}
            if let Some(group)=document.groups.iter().find(|group|group.id==*group_id){
                if group.visible&&group.opacity>0.0{
                    content.push_str(&group_start(group,size));
                    for child_id in &group.layer_ids{
                        if let Some((child_index,child))=document.layers.iter().enumerate().find(|(_,candidate)|candidate.id==*child_id){
                            content.push_str(&layer_svg(child,size,child_index,asset_root,resource_root));
                        }
                    }
                    content.push_str("</g>");
                }
            }
        }else{
            content.push_str(&layer_svg(layer,size,index,asset_root,resource_root));
        }
    }
    format!("<?xml version=\"1.0\" encoding=\"UTF-8\"?><svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"{size}\" height=\"{size}\" viewBox=\"0 0 {size} {size}\"><title>{}</title><defs>{defs}</defs>{content}</svg>",
        esc(&document.document.name))
}

fn system_font_database() -> &'static Arc<resvg::usvg::fontdb::Database> {
    static FONT_DB: OnceLock<Arc<resvg::usvg::fontdb::Database>> = OnceLock::new();
    FONT_DB.get_or_init(|| {
        let mut database = resvg::usvg::fontdb::Database::new();
        database.load_system_fonts();
        Arc::new(database)
    })
}

pub fn system_font_weights(family: &str) -> Vec<u16> {
    let mut weights = system_font_database().faces()
        .filter(|face| face.style == resvg::usvg::fontdb::Style::Normal
            && face.families.iter().any(|name| name.0.eq_ignore_ascii_case(family)))
        .map(|face| face.weight.0)
        .collect::<Vec<_>>();
    weights.sort_unstable();
    weights.dedup();
    weights
}

pub fn system_font_families() -> Vec<String> {
    let mut families = system_font_database().faces()
        .flat_map(|face| face.families.iter().map(|family| family.0.clone()))
        .collect::<Vec<_>>();
    families.sort_by_key(|family| family.to_lowercase());
    families.dedup_by(|left,right| left.eq_ignore_ascii_case(right));
    families
}

pub fn render_png(document:&IconDocument,size:u32,asset_root:Option<&Path>,resource_root:Option<&Path>)->Result<Vec<u8>,RenderError>{
    if !(16..=4096).contains(&size){return Err(RenderError::Format("PNG size must be between 16 and 4096 pixels".into()));}
    let svg=render_svg(document,asset_root,resource_root);
    let mut options=resvg::usvg::Options::default();
    options.fontdb=system_font_database().clone();
    let tree=resvg::usvg::Tree::from_str(&svg,&options).map_err(|e|RenderError::Svg(e.to_string()))?;
    let mut pixmap=tiny_skia::Pixmap::new(size,size).ok_or(RenderError::ImageAllocation)?;
    let transform=tiny_skia::Transform::from_scale(size as f32/document.document.canvas_size as f32,size as f32/document.document.canvas_size as f32);
    resvg::render(&tree,transform,&mut pixmap.as_mut());
    pixmap.encode_png().map_err(|e|RenderError::Png(e.to_string()))
}

pub fn write_export(document:&IconDocument,path:&Path,format:&str,size:u32,asset_root:Option<&Path>,resource_root:Option<&Path>)->Result<(),RenderError>{
    let bytes=match format.to_ascii_lowercase().as_str(){
        "svg"=>render_svg(document,asset_root,resource_root).into_bytes(),
        "png"=>render_png(document,size,asset_root,resource_root)?,
        "ico"=>{
            if !(16..=256).contains(&size) {
                return Err(RenderError::Format("ICO size must be between 16 and 256 pixels".into()));
            }
            build_ico(render_png(document,size,asset_root,resource_root)?,size)?
        },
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
    use super::*;use crate::model::{Gradient,GradientStop,IconDocument,Group,Transform,Layer};

    #[test]
    fn system_font_families_are_sorted_and_case_insensitively_unique() {
        let families=system_font_families();
        let mut sorted=families.clone();
        sorted.sort_by_key(|family|family.to_lowercase());
        assert_eq!(families,sorted);
        for pair in families.windows(2) {
            assert!(!pair[0].eq_ignore_ascii_case(&pair[1]));
        }
    }

    #[test]
    fn asset_resolution_is_confined_to_managed_roots() {
        let temp=tempfile::tempdir().unwrap();
        let assets=temp.path().join("assets");
        fs::create_dir_all(assets.join("user")).unwrap();
        fs::write(assets.join("user/icon.png"),[1,2,3]).unwrap();
        let valid=resolve_asset("user/icon.png",Some(&assets),None);
        assert!(valid.is_some());
        assert!(resolve_asset("../outside.png",Some(&assets),None).is_none());
        let absolute=assets.join("user/icon.png").to_string_lossy().to_string();
        assert!(resolve_asset(&absolute,Some(&assets),None).is_none());
    }

    #[test]fn svg_render_preserves_document_metadata(){let svg=render_svg(&IconDocument::starter(),None,None);assert!(svg.starts_with("<?xml"));assert!(svg.contains("<linearGradient"));assert!(svg.contains("<path"));assert!(svg.contains("New Icon"));}
    #[test]fn radial_gradient_renders_as_radial_gradient(){
        let mut doc=IconDocument::starter();
        doc.layers[0].base.fill.gradient=Some(Gradient{kind:"radial".into(),angle:0.0,center_x:0.3,center_y:0.4,radius:0.7,
            stops:vec![GradientStop{position:0.0,color:"#FFF".into()},GradientStop{position:1.0,color:"#000".into()}]});
        assert!(render_svg(&doc,None,None).contains("<radialGradient"));
    }
    #[test]fn custom_path_is_emitted(){
        let mut doc=IconDocument::starter();
        doc.layers[0].base.shape="path".into();
        doc.layers[0].base.custom_path="M 10 20 L 400 20 L 256 400 Z".into();
        assert!(render_svg(&doc,None,None).contains("M 10 20 L 400 20 L 256 400 Z"));
    }
    #[test]fn shadow_filter_uses_configured_color_opacity_and_offset(){
        let mut doc=IconDocument::starter();
        let shadow=&mut doc.layers[0].effects.shadow;
        shadow.enabled=true;shadow.color="#FF0000".into();shadow.opacity=0.75;
        shadow.offset_x=0.1;shadow.offset_y=-0.05;shadow.blur=0.2;
        let svg=render_svg(&doc,None,None);
        assert!(svg.contains("flood-color=\"#FF0000\""));
        assert!(svg.contains("flood-opacity=\"0.7500\""));
        assert!(svg.contains("dx=\"51.2\""));
        assert!(svg.contains("dy=\"-25.6\""));
        assert!(svg.contains("url(#shadow-0)"));
    }
    #[test]fn group_opacity_wraps_child_layers(){
        let mut doc=IconDocument::starter();
        let child=Layer::default();let group_id="group-a".to_string();
        doc.layers[0].group_id=Some(group_id.clone());
        doc.layers.push(Layer{id:"child-b".into(),group_id:Some(group_id.clone()),..child});
        doc.groups.push(Group{id:group_id,name:"Test group".into(),visible:true,locked:false,opacity:0.4,
            transform:Transform::default(),layer_ids:doc.layers.iter().map(|l|l.id.clone()).collect()});
        let svg=render_svg(&doc,None,None);
        assert!(svg.contains("<g opacity=\"0.4\" transform="));
        assert_eq!(svg.matches("<g opacity=\"0.4\"").count(),1);
        assert!(svg.contains("</g></g>"));
    }
    #[test]fn ico_and_icns_headers_are_correct(){
        let ico=build_ico(vec![1,2,3],256).unwrap();assert_eq!(&ico[0..6],&[0,0,1,0,1,0]);assert_eq!(&ico[6..8],&[0,0]);
        let icns=build_icns(vec![1,2,3],512).unwrap();assert_eq!(&icns[0..4],b"icns");assert_eq!(&icns[8..12],b"ic09");
    }
    #[test]fn ico_writer_rejects_dimensions_above_256(){
        let doc=IconDocument::starter();
        let result=write_export(&doc,std::path::Path::new("unused.ico"),"ico",512,None,None);
        assert!(matches!(result,Err(RenderError::Format(_))));
    }
    #[test]fn starter_document_rasterizes_to_a_valid_png(){
        let png=render_png(&IconDocument::starter(),128,None,None).unwrap();
        assert!(png.len()>64);
        assert_eq!(&png[..8],&[137,80,78,71,13,10,26,10]);
    }
}