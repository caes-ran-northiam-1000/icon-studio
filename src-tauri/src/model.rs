use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use thiserror::Error;
use uuid::Uuid;

fn default_format() -> String { "icon-studio".to_owned() }
fn default_version() -> u32 { 2 }
fn default_name() -> String { "Untitled icon".to_owned() }
fn default_canvas() -> u32 { 512 }
fn default_true() -> bool { true }
fn default_opacity() -> f32 { 1.0 }
fn default_scale() -> f32 { 1.0 }
fn default_accent() -> String { "#5B8DEF".to_owned() }
fn default_white() -> String { "#FFFFFF".to_owned() }
fn default_black() -> String { "#000000".to_owned() }
fn default_overlay_color() -> String { "#FFFFFF".to_owned() }
fn default_padding() -> f32 { 0.08 }
fn default_blur() -> f32 { 0.06 }
fn default_shadow_opacity() -> f32 { 0.35 }
fn default_offset_y() -> f32 { 0.04 }
fn default_shape() -> String { "rounded".to_owned() }
fn default_overlay_kind() -> String { "none".to_owned() }
fn default_glyph() -> String { "★".to_owned() }
fn default_symbol() -> String { "sparkle".to_owned() }
fn default_now() -> String { chrono::Utc::now().to_rfc3339() }
fn new_id() -> String { Uuid::new_v4().simple().to_string() }
fn default_layer_name() -> String { "Layer".to_owned() }
fn default_angle() -> f32 { 45.0 }
fn default_overlay_scale() -> f32 { 0.5 }
fn default_linear() -> String { "linear".to_owned() }
fn default_center() -> f32 { 0.5 }
fn default_radius() -> f32 { 0.5 }
fn default_line_cap() -> String { "round".to_owned() }
fn default_line_join() -> String { "round".to_owned() }
fn default_miter_limit() -> f32 { 4.0 }
fn default_alignment() -> String { "center".to_owned() }
fn default_font_size() -> f32 { 180.0 }
fn default_font_weight() -> u16 { 700 }
fn default_artboard_id() -> String { "main".to_owned() }
fn default_artboard_name() -> String { "Artboard 1".to_owned() }

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct IconDocument {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub family: Option<IconFamily>,
    #[serde(default = "default_format")]
    pub format: String,
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default)]
    pub document: DocumentMeta,
    #[serde(default)]
    pub selected: Option<usize>,
    #[serde(default)]
    pub layers: Vec<Layer>,
    #[serde(default)]
    pub groups: Vec<Group>,
    #[serde(default)]
    pub guides: Vec<CanvasGuide>,
    #[serde(default)]
    pub annotations: Vec<ReviewAnnotation>,
    #[serde(default)]
    pub color_styles: Vec<SharedColorStyle>,
    #[serde(default)]
    pub artboards: Vec<Artboard>,
    #[serde(default = "default_artboard_id")]
    pub active_artboard_id: String,
    #[serde(default = "default_artboard_name")]
    pub active_artboard_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SharedColorStyle {
    pub id:String,
    pub name:String,
    pub kind:String,
    pub color:String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CanvasGuide {
    pub id:String,
    pub axis:String,
    pub position:f32,
    #[serde(default)]
    pub locked:bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ReviewAnnotation {
    pub id:String,
    pub body:String,
    pub target_artboard_id:String,
    #[serde(default)]
    pub target_layer_id:Option<String>,
    pub x:f32,
    pub y:f32,
    pub created_at:String,
    pub updated_at:String,
    #[serde(default)]
    pub resolved:bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct IconFamily {
    pub master_id: String,
    pub variants: Vec<FamilyVariant>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct FamilyVariant {
    pub board_id: String,
    pub size: u32,
    pub style: String,
    #[serde(default)]
    pub overrides: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Artboard {
    #[serde(default = "new_id")]
    pub id: String,
    #[serde(default = "default_artboard_name")]
    pub name: String,
    #[serde(default = "default_canvas")]
    pub canvas_size: u32,
    #[serde(default)]
    pub background: Option<Fill>,
    #[serde(default)]
    pub selected: Option<usize>,
    #[serde(default)]
    pub layers: Vec<Layer>,
    #[serde(default)]
    pub groups: Vec<Group>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Group {
    #[serde(default = "new_id")]
    pub id: String,
    #[serde(default = "default_group_name")]
    pub name: String,
    #[serde(default = "default_true")]
    pub visible: bool,
    #[serde(default)]
    pub locked: bool,
    #[serde(default = "default_opacity")]
    pub opacity: f32,
    #[serde(default)]
    pub transform: Transform,
    #[serde(default)]
    pub layer_ids: Vec<String>,
}
fn default_group_name() -> String { "Group".to_owned() }

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DocumentMeta {
    #[serde(default = "new_id")]
    pub id: String,
    #[serde(default = "default_name")]
    pub name: String,
    #[serde(default)]
    pub author: String,
    #[serde(default = "default_now")]
    pub created_at: String,
    #[serde(default = "default_now")]
    pub modified_at: String,
    #[serde(default = "default_canvas")]
    pub canvas_size: u32,
    #[serde(default)]
    pub background: Option<Fill>,
}
impl Default for DocumentMeta {
    fn default() -> Self {
        Self { id: new_id(), name: default_name(), author: String::new(), created_at: default_now(),
            modified_at: default_now(), canvas_size: default_canvas(), background: None }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Layer {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub component_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub component_layer_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fill_style_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stroke_style_id: Option<String>,
    #[serde(default = "new_id")]
    pub id: String,
    #[serde(default = "default_layer_name")]
    pub name: String,
    #[serde(default = "default_true")]
    pub visible: bool,
    #[serde(default)]
    pub locked: bool,
    #[serde(default = "default_opacity")]
    pub opacity: f32,
    #[serde(default)]
    pub group_id: Option<String>,
    #[serde(default)]
    pub base: BaseShape,
    #[serde(default)]
    pub overlay: Overlay,
    #[serde(default)]
    pub effects: Effects,
}
impl Default for Layer {
    fn default() -> Self {
        Self { component_id: None, component_layer_id: None, fill_style_id:None, stroke_style_id:None, id: new_id(), name: default_layer_name(), visible: true, locked: false,
            opacity: 1.0, group_id: None, base: BaseShape::default(), overlay: Overlay::default(),
            effects: Effects::default() }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BaseShape {
    #[serde(default)]
    pub clip_path: String,
    #[serde(default = "default_shape")]
    pub shape: String,
    #[serde(default)]
    pub custom_path: String,
    #[serde(default)]
    pub fill: Fill,
    #[serde(default)]
    pub border: Border,
    #[serde(default)]
    pub padding: Padding,
}
impl Default for BaseShape {
    fn default() -> Self {
        Self { clip_path: String::new(), shape: default_shape(), custom_path: String::new(), fill: Fill::default(),
            border: Border::default(), padding: Padding::default() }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Fill {
    #[serde(default = "default_accent")]
    pub color: String,
    #[serde(default)]
    pub gradient: Option<Gradient>,
}
impl Default for Fill {
    fn default() -> Self { Self { color: default_accent(), gradient: None } }
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Gradient {
    #[serde(default = "default_linear")]
    pub kind: String,
    #[serde(default = "default_angle")]
    pub angle: f32,
    #[serde(default = "default_center")]
    pub center_x: f32,
    #[serde(default = "default_center")]
    pub center_y: f32,
    #[serde(default = "default_radius")]
    pub radius: f32,
    #[serde(default)]
    pub stops: Vec<GradientStop>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct GradientStop { pub position: f32, pub color: String }

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Border {
    #[serde(default)]
    pub width: f32,
    #[serde(default = "default_white")]
    pub color: String,
    #[serde(default = "default_line_cap")]
    pub line_cap: String,
    #[serde(default = "default_line_join")]
    pub line_join: String,
    #[serde(default)]
    pub dash_array: String,
    #[serde(default = "default_miter_limit")]
    pub miter_limit: f32,
}
impl Default for Border {
    fn default() -> Self {
        Self { width: 0.0, color: default_white(), line_cap: default_line_cap(),
            line_join: default_line_join(), dash_array: String::new(), miter_limit:default_miter_limit() }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Padding {
    #[serde(default = "default_padding")]
    pub amount: f32,
}
impl Default for Padding { fn default() -> Self { Self { amount: default_padding() } } }

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Overlay {
    #[serde(default = "default_overlay_kind")]
    pub kind: String,
    #[serde(default)]
    pub text: String,
    #[serde(default = "default_glyph")]
    pub glyph: String,
    #[serde(default = "default_symbol")]
    pub symbol: String,
    #[serde(default)]
    pub file_path: String,
    #[serde(default = "default_overlay_color")]
    pub color: String,
    #[serde(default)]
    pub font_family: String,
    #[serde(default = "default_true")]
    pub bold: bool,
    #[serde(default = "default_overlay_scale")]
    pub scale: f32,
    #[serde(default)]
    pub offset_x: f32,
    #[serde(default)]
    pub offset_y: f32,
    #[serde(default = "default_opacity")]
    pub opacity: f32,
    #[serde(default = "default_font_size")]
    pub font_size: f32,
    #[serde(default = "default_font_weight")]
    pub font_weight: u16,
    #[serde(default)]
    pub italic: bool,
    #[serde(default = "default_alignment")]
    pub alignment: String,
    #[serde(default)]
    pub letter_spacing: f32,
}
impl Default for Overlay {
    fn default() -> Self {
        Self { kind: default_overlay_kind(), text: String::new(), glyph: default_glyph(),
            symbol: default_symbol(), file_path: String::new(), color: default_overlay_color(),
            font_family: String::new(), bold: true, scale: 0.5, offset_x: 0.0, offset_y: 0.0,
            opacity: 1.0, font_size: default_font_size(), font_weight: default_font_weight(),
            italic: false, alignment: default_alignment(), letter_spacing: 0.0 }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Effects {
    #[serde(default)]
    pub shadow: Shadow,
    #[serde(default)]
    pub transform: Transform,
}
impl Default for Effects { fn default() -> Self { Self { shadow: Shadow::default(), transform: Transform::default() } } }

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Shadow {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub offset_x: f32,
    #[serde(default = "default_offset_y")]
    pub offset_y: f32,
    #[serde(default = "default_blur")]
    pub blur: f32,
    #[serde(default = "default_black")]
    pub color: String,
    #[serde(default = "default_shadow_opacity")]
    pub opacity: f32,
}
impl Default for Shadow {
    fn default() -> Self {
        Self { enabled: false, offset_x: 0.0, offset_y: 0.04, blur: 0.06,
            color: default_black(), opacity: 0.35 }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Transform {
    #[serde(default)]
    pub rotation: f32,
    #[serde(default = "default_scale")]
    pub scale: f32,
    #[serde(default)]
    pub offset_x: f32,
    #[serde(default)]
    pub offset_y: f32,
}
impl Default for Transform {
    fn default() -> Self { Self { rotation: 0.0, scale: 1.0, offset_x: 0.0, offset_y: 0.0 } }
}

#[derive(Debug, Error)]
pub enum ModelError {
    #[error("Unsupported project format: {0}")]
    Format(String),
    #[error("Project version {0} is newer than this application supports")]
    Version(u32),
    #[error("{0}")]
    Invalid(String),
}

impl IconDocument {
    pub fn starter() -> Self {
        let background = Layer {
            name: "Background".into(),
            base: BaseShape {
                shape: "squircle".into(),
                fill: Fill { color: "#6D8DFF".into(), gradient: Some(Gradient {
                    kind: "linear".into(), angle: 135.0, center_x: 0.5, center_y: 0.5, radius: 0.5,
                    stops: vec![
                        GradientStop { position: 0.0, color: "#8B5CF6".into() },
                        GradientStop { position: 1.0, color: "#2563EB".into() },
                    ]
                })},
                ..BaseShape::default()
            },
            ..Layer::default()
        };
        Self {
            format: default_format(), version: 2, family: None,
            document: DocumentMeta { name: "New Icon".into(), ..DocumentMeta::default() },
            selected: Some(0), layers: vec![background], groups: Vec::new(), guides:Vec::new(),annotations:Vec::new(),color_styles:Vec::new(),
            artboards: Vec::new(), active_artboard_id: default_artboard_id(),
            active_artboard_name: default_artboard_name(),
        }
    }

    pub fn repair_duplicate_ids(&mut self) {
        repair_stack_ids(&mut self.layers, &mut self.groups);
        if self.active_artboard_id.trim().is_empty() { self.active_artboard_id = default_artboard_id(); }
        if self.active_artboard_name.trim().is_empty() { self.active_artboard_name = default_artboard_name(); }
        // The active artboard is part of the same identity namespace as the
        // saved inactive artboards. Seed it first so a stale/corrupt snapshot
        // cannot keep the active ID and make the entire project unopenable.
        let mut board_ids = HashSet::from([self.active_artboard_id.clone()]);
        for board in &mut self.artboards {
            if board.id.is_empty() || !board_ids.insert(board.id.clone()) {
                board.id = new_id();
                board_ids.insert(board.id.clone());
            }
            repair_stack_ids(&mut board.layers, &mut board.groups);
        }
    }

    pub fn validate(&self) -> Result<(), ModelError> {
        if self.format != "icon-studio" { return Err(ModelError::Format(self.format.clone())); }
        if self.version > 2 { return Err(ModelError::Version(self.version)); }
        if !(16..=2048).contains(&self.document.canvas_size) {
            return Err(ModelError::Invalid("Canvas size must be between 16 and 2048 pixels".into()));
        }
        if self.document.name.trim().is_empty() || self.document.name.chars().count() > 120 {
            return Err(ModelError::Invalid("Document name must contain 1–120 characters".into()));
        }
        if self.document.author.chars().count() > 120 {
            return Err(ModelError::Invalid("Document author cannot exceed 120 characters".into()));
        }
        if self.active_artboard_id.trim().is_empty() {
            return Err(ModelError::Invalid("The active artboard needs a stable ID".into()));
        }
        if self.active_artboard_name.chars().count() > 80 {
            return Err(ModelError::Invalid("Artboard name cannot exceed 80 characters".into()));
        }
        validate_stack(&self.layers, self.selected, &self.groups, "layers")?;
        if self.color_styles.len()>128 {
            return Err(ModelError::Invalid("A project can contain at most 128 shared color styles".into()));
        }
        let mut color_style_ids=HashMap::new();
        let mut color_style_names=HashSet::new();
        for style in &self.color_styles {
            let name=style.name.trim().to_lowercase();
            if style.id.trim().is_empty() || color_style_ids.insert(style.id.as_str(),style.kind.as_str()).is_some()
                || name.is_empty() || name.chars().count()>60 || !color_style_names.insert(name)
                || !["fill","stroke"].contains(&style.kind.as_str()) {
                return Err(ModelError::Invalid("Each shared color style needs a unique ID/name and fill or stroke kind".into()));
            }
            check_color(&style.color)?;
        }
        for layers in std::iter::once(&self.layers).chain(self.artboards.iter().map(|board|&board.layers)) {
            for layer in layers {
                if layer.fill_style_id.as_ref().is_some_and(|id|color_style_ids.get(id.as_str())!=Some(&"fill")) {
                    return Err(ModelError::Invalid(format!("Layer {} references a missing or non-fill color style",layer.id)));
                }
                if layer.stroke_style_id.as_ref().is_some_and(|id|color_style_ids.get(id.as_str())!=Some(&"stroke")) {
                    return Err(ModelError::Invalid(format!("Layer {} references a missing or non-stroke color style",layer.id)));
                }
            }
        }
        if self.guides.len()>100 {
            return Err(ModelError::Invalid("A document can contain at most 100 guides".into()));
        }
        let mut guide_ids=HashSet::new();
        for guide in &self.guides {
            if guide.id.trim().is_empty() || !guide_ids.insert(guide.id.as_str()) ||
                !["horizontal","vertical"].contains(&guide.axis.as_str()) ||
                !guide.position.is_finite() || !(0.0..=1.0).contains(&guide.position) {
                return Err(ModelError::Invalid("Each guide needs a unique ID, a supported axis and a normalized position".into()));
            }
        }
        if self.artboards.len() > 24 {
            return Err(ModelError::Invalid("A project can contain at most 25 artboards including the active artboard".into()));
        }
        let mut board_ids = HashSet::new();
        board_ids.insert(self.active_artboard_id.as_str());
        for (index, board) in self.artboards.iter().enumerate() {
            let label = format!("artboards[{index}]");
            if board.id.is_empty() || !board_ids.insert(board.id.as_str()) {
                return Err(ModelError::Invalid(format!("{label}.id must be unique")));
            }
            if board.name.trim().is_empty() || board.name.chars().count() > 80 {
                return Err(ModelError::Invalid(format!("{label}.name must contain 1–80 characters")));
            }
            if !(16..=2048).contains(&board.canvas_size) {
                return Err(ModelError::Invalid(format!("{label}.canvas_size must be between 16 and 2048")));
            }
            if let Some(bg) = &board.background { validate_fill(bg, &format!("{label}.background"))?; }
            validate_stack(&board.layers, board.selected, &board.groups, &label)?;
        }
        if self.annotations.len()>2000 {
            return Err(ModelError::Invalid("A document can contain at most 2000 review annotations".into()));
        }
        let mut annotation_ids=HashSet::new();
        for annotation in &self.annotations {
            if annotation.id.trim().is_empty() || !annotation_ids.insert(annotation.id.as_str()) ||
                annotation.body.trim().is_empty() || annotation.body.chars().count()>1000 ||
                annotation.target_artboard_id.trim().is_empty() || annotation.target_artboard_id.chars().count()>80 ||
                !annotation.x.is_finite() || !annotation.y.is_finite() ||
                !(0.0..=1.0).contains(&annotation.x) || !(0.0..=1.0).contains(&annotation.y) ||
                annotation.created_at.chars().count()>64 || annotation.updated_at.chars().count()>64 {
                return Err(ModelError::Invalid("Each review annotation needs a unique ID, a 1–1000 character body, a valid artboard anchor and normalized coordinates".into()));
            }
        }
        if let Some(family) = &self.family {
            if !board_ids.contains(family.master_id.as_str()) || family.variants.len() > 24 {
                return Err(ModelError::Invalid("Invalid family master or variant count".into()));
            }
            let mut variants = HashSet::new();
            for variant in &family.variants {
                if !board_ids.contains(variant.board_id.as_str()) || variant.board_id == family.master_id ||
                    !variants.insert(variant.board_id.as_str()) || !(16..=2048).contains(&variant.size) ||
                    !["original","outline","dark"].contains(&variant.style.as_str()) {
                    return Err(ModelError::Invalid("Invalid family variant".into()));
                }
            }
        }
        if let Some(background) = &self.document.background {
            validate_fill(background, "document.background")?;
        }
        Ok(())
    }

    pub fn touch(&mut self) { self.document.modified_at = chrono::Utc::now().to_rfc3339(); }
}

fn repair_stack_ids(layers: &mut [Layer], groups: &mut [Group]) {
    let mut seen = HashSet::new();
    for layer in layers.iter_mut() {
        if layer.id.is_empty() || !seen.insert(layer.id.clone()) {
            layer.id = new_id();
            seen.insert(layer.id.clone());
        }
    }
    let layer_ids: HashSet<String> = layers.iter().map(|layer| layer.id.clone()).collect();
    let mut group_ids = HashSet::new();
    for group in groups {
        if group.id.is_empty() || !group_ids.insert(group.id.clone()) {
            group.id = new_id();
            group_ids.insert(group.id.clone());
        }
        group.layer_ids.retain(|id| layer_ids.contains(id));
    }
}

fn validate_stack(layers: &[Layer], selected: Option<usize>, groups: &[Group], label: &str) -> Result<(), ModelError> {
    if layers.len() > 200 {
        return Err(ModelError::Invalid(format!("{label} can contain at most 200 layers")));
    }
    if selected.is_some_and(|index| index >= layers.len()) {
        return Err(ModelError::Invalid(format!("{label}.selected is outside the layer stack")));
    }
    let mut ids = HashSet::new();
    let indices: HashMap<&str, usize> = layers.iter().enumerate().map(|(i, layer)| (layer.id.as_str(), i)).collect();
    for (index, layer) in layers.iter().enumerate() {
        let field = format!("{label}[{index}]");
        if layer.id.is_empty() || !ids.insert(layer.id.as_str()) {
            return Err(ModelError::Invalid(format!("{field}.id must be unique and non-empty")));
        }
        if !["none","rounded","square","circle","squircle","diamond","hexagon","star","badge","path"].contains(&layer.base.shape.as_str()) {
            return Err(ModelError::Invalid(format!("{field} has unsupported shape: {}", layer.base.shape)));
        }
        if layer.base.shape == "path" { validate_path(&layer.base.custom_path, &field)?; }
        if !layer.base.clip_path.is_empty() { validate_path(&layer.base.clip_path, &field)?; }
        if layer.name.trim().is_empty() || layer.name.chars().count() > 80 {
            return Err(ModelError::Invalid(format!("{field}.name must contain 1–80 characters")));
        }
        if !["none","text","glyph","symbol","file"].contains(&layer.overlay.kind.as_str()) {
            return Err(ModelError::Invalid(format!("{field} has an unsupported overlay kind")));
        }
        if layer.overlay.kind == "symbol" && !["sparkle","plus","minus","cross","check","dot"].contains(&layer.overlay.symbol.as_str()) {
            return Err(ModelError::Invalid(format!("{field} has an unsupported built-in symbol")));
        }
        check_range(layer.opacity,0.0,1.0,&format!("{field}.opacity"))?;
        check_range(layer.base.padding.amount,0.0,0.45,&format!("{field}.base.padding"))?;
        check_range(layer.base.border.width,0.0,0.25,&format!("{field}.base.border.width"))?;
        validate_fill(&layer.base.fill,&format!("{field}.base.fill"))?;
        check_color(&layer.base.border.color)?;
        if !["butt","round","square"].contains(&layer.base.border.line_cap.as_str()) {
            return Err(ModelError::Invalid(format!("{field}.base.border.line_cap is invalid")));
        }
        if !["miter","round","bevel"].contains(&layer.base.border.line_join.as_str()) {
            return Err(ModelError::Invalid(format!("{field}.base.border.line_join is invalid")));
        }
        validate_dash_array(&layer.base.border.dash_array,&field)?;
        check_range(layer.base.border.miter_limit,1.0,20.0,&format!("{field}.base.border.miter_limit"))?;
        check_color(&layer.overlay.color)?;
        check_range(layer.overlay.scale,0.05,1.0,&format!("{field}.overlay.scale"))?;
        check_range(layer.overlay.opacity,0.0,1.0,&format!("{field}.overlay.opacity"))?;
        check_range(layer.overlay.offset_x,-0.5,0.5,&format!("{field}.overlay.offset_x"))?;
        check_range(layer.overlay.offset_y,-0.5,0.5,&format!("{field}.overlay.offset_y"))?;
        check_range(layer.overlay.font_size,8.0,512.0,&format!("{field}.overlay.font_size"))?;
        check_range(layer.overlay.letter_spacing,-40.0,100.0,&format!("{field}.overlay.letter_spacing"))?;
        if !(100..=900).contains(&layer.overlay.font_weight) {
            return Err(ModelError::Invalid(format!("{field}.overlay.font_weight must be 100–900")));
        }
        if !["left","center","right"].contains(&layer.overlay.alignment.as_str()) {
            return Err(ModelError::Invalid(format!("{field}.overlay.alignment is invalid")));
        }
        if layer.overlay.kind == "text" && layer.overlay.text.chars().count() > 128 {
            return Err(ModelError::Invalid(format!("{field} text overlay exceeds 128 characters")));
        }
        if layer.overlay.font_family.chars().count() > 128 || layer.overlay.glyph.chars().count() > 8 {
            return Err(ModelError::Invalid(format!("{field} font family or glyph is too long")));
        }
        if layer.overlay.file_path.len() > 1024 {
            return Err(ModelError::Invalid(format!("{field}.overlay.file_path exceeds 1024 bytes")));
        }
        if layer.overlay.kind == "file" && layer.overlay.file_path.trim().is_empty() {
            return Err(ModelError::Invalid(format!("{field} file overlay has no asset path")));
        }
        check_range(layer.effects.transform.rotation,-180.0,180.0,&format!("{field}.transform.rotation"))?;
        check_range(layer.effects.transform.scale,0.1,2.0,&format!("{field}.transform.scale"))?;
        check_range(layer.effects.transform.offset_x,-0.5,0.5,&format!("{field}.transform.offset_x"))?;
        check_range(layer.effects.transform.offset_y,-0.5,0.5,&format!("{field}.transform.offset_y"))?;
        check_range(layer.effects.shadow.offset_x,-0.5,0.5,&format!("{field}.shadow.offset_x"))?;
        check_range(layer.effects.shadow.offset_y,-0.5,0.5,&format!("{field}.shadow.offset_y"))?;
        check_range(layer.effects.shadow.blur,0.0,0.5,&format!("{field}.shadow.blur"))?;
        check_range(layer.effects.shadow.opacity,0.0,1.0,&format!("{field}.shadow.opacity"))?;
        check_color(&layer.effects.shadow.color)?;
    }

    let mut group_ids = HashSet::new();
    let mut assigned = HashSet::new();
    for (index, group) in groups.iter().enumerate() {
        let field = format!("{label}.groups[{index}]");
        if group.id.is_empty() || !group_ids.insert(group.id.as_str()) {
            return Err(ModelError::Invalid(format!("{field}.id must be unique")));
        }
        if group.name.trim().is_empty() || group.name.chars().count() > 80 {
            return Err(ModelError::Invalid(format!("{field}.name must contain 1–80 characters")));
        }
        check_range(group.opacity,0.0,1.0,&format!("{field}.opacity"))?;
        check_range(group.transform.rotation,-180.0,180.0,&format!("{field}.transform.rotation"))?;
        check_range(group.transform.scale,0.1,2.0,&format!("{field}.transform.scale"))?;
        check_range(group.transform.offset_x,-0.5,0.5,&format!("{field}.transform.offset_x"))?;
        check_range(group.transform.offset_y,-0.5,0.5,&format!("{field}.transform.offset_y"))?;
        if group.layer_ids.len() < 2 {
            return Err(ModelError::Invalid(format!("{field} needs at least two layers")));
        }
        let mut positions = Vec::new();
        for id in &group.layer_ids {
            let position = indices.get(id.as_str()).ok_or_else(|| ModelError::Invalid(format!("{field} references missing layer {id}")))?;
            if !assigned.insert(id.as_str()) {
                return Err(ModelError::Invalid(format!("Layer {id} belongs to multiple groups")));
            }
            if layers[*position].group_id.as_deref() != Some(group.id.as_str()) {
                return Err(ModelError::Invalid(format!("Layer {id} group_id does not match {field}")));
            }
            positions.push(*position);
        }
        positions.sort_unstable();
        if positions.windows(2).any(|pair| pair[1] != pair[0] + 1) {
            return Err(ModelError::Invalid(format!("{field} members must be adjacent in the layer order")));
        }
    }
    for layer in layers {
        if let Some(group_id) = &layer.group_id {
            if !group_ids.contains(group_id.as_str()) || !assigned.contains(layer.id.as_str()) {
                return Err(ModelError::Invalid(format!("Layer {} references a missing or inconsistent group",layer.id)));
            }
        }
    }
    Ok(())
}

fn validate_path(path: &str, label: &str) -> Result<(), ModelError> {
    if path.trim().is_empty() || path.len() > 8192 {
        return Err(ModelError::Invalid(format!("{label}.base.custom_path must be a non-empty SVG path up to 8192 bytes")));
    }
    let mut parser = svgtypes::PathParser::from(path);
    let mut has_move = false;
    let mut segments = 0usize;
    while let Some(segment) = parser.next() {
        let segment = segment.map_err(|_| ModelError::Invalid(format!("{label}.base.custom_path is not valid SVG path data")))?;
        if segments == 0 && !matches!(segment, svgtypes::PathSegment::MoveTo { .. }) {
            return Err(ModelError::Invalid(format!("{label}.base.custom_path must begin with a move command")));
        }
        if matches!(segment, svgtypes::PathSegment::MoveTo { .. }) { has_move = true; }
        segments += 1;
        if segments > 2048 {
            return Err(ModelError::Invalid(format!("{label}.base.custom_path contains too many path segments")));
        }
    }
    if !has_move || segments == 0 {
        return Err(ModelError::Invalid(format!("{label}.base.custom_path must contain a move command")));
    }
    Ok(())
}

fn validate_dash_array(value: &str, label: &str) -> Result<(), ModelError> {
    if value.trim().is_empty() { return Ok(()); }
    let mut count = 0;
    for part in value.split(|c: char| c == ',' || c.is_whitespace()).filter(|part| !part.is_empty()) {
        count += 1;
        let number: f32 = part.parse().map_err(|_| ModelError::Invalid(format!("{label}.base.border.dash_array is invalid")))?;
        if !number.is_finite() || number <= 0.0 || number > 4096.0 || count > 16 {
            return Err(ModelError::Invalid(format!("{label}.base.border.dash_array values must be 0–4096 with at most 16 entries")));
        }
    }
    Ok(())
}

fn validate_fill(fill: &Fill, label: &str) -> Result<(), ModelError> {
    check_color(&fill.color)?;
    if let Some(gradient) = &fill.gradient {
        if !["linear","radial"].contains(&gradient.kind.as_str()) {
            return Err(ModelError::Invalid(format!("{label}.gradient.kind must be linear or radial")));
        }
        if gradient.stops.len() < 2 || gradient.stops.len() > 16 {
            return Err(ModelError::Invalid(format!("{label} gradient needs 2–16 stops")));
        }
        if !gradient.angle.is_finite() {
            return Err(ModelError::Invalid(format!("{label} gradient angle is not finite")));
        }
        check_range(gradient.center_x,0.0,1.0,"gradient center x")?;
        check_range(gradient.center_y,0.0,1.0,"gradient center y")?;
        check_range(gradient.radius,0.01,1.0,"gradient radius")?;
        let mut previous = -1.0_f32;
        for stop in &gradient.stops {
            check_range(stop.position,0.0,1.0,"gradient stop position")?;
            if stop.position < previous {
                return Err(ModelError::Invalid(format!("{label} gradient stops must be ordered from left to right")));
            }
            previous = stop.position;
            check_color(&stop.color)?;
        }
    }
    Ok(())
}
fn check_range(value: f32,min: f32,max: f32,label: &str)->Result<(),ModelError>{
    if !value.is_finite()||value<min||value>max{
        return Err(ModelError::Invalid(format!("{label} must be between {min} and {max}")));
    }
    Ok(())
}
fn check_color(value:&str)->Result<(),ModelError>{
    let digits=value.strip_prefix('#').unwrap_or("");
    if !matches!(digits.len(),3|6|8)||!digits.chars().all(|c|c.is_ascii_hexdigit()){
        return Err(ModelError::Invalid(format!("Invalid hexadecimal color: {value}")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn starter_document_is_valid() { assert!(IconDocument::starter().validate().is_ok()); }

    #[test]
    fn legacy_v1_project_deserializes_and_migrates_defaults() {
        let raw = r##"{
          "format":"icon-studio","version":1,
          "document":{"name":"Legacy","canvas_size":512},
          "selected":0,
          "layers":[{"name":"Base","base":{"shape":"circle","fill":{"color":"#FF0000"}},
            "overlay":{"kind":"none"}}]
        }"##;
        let doc: IconDocument = serde_json::from_str(raw).unwrap();
        assert_eq!(doc.document.name, "Legacy");
        assert_eq!(doc.layers[0].base.shape, "circle");
        assert_eq!(doc.layers[0].base.padding.amount, 0.08);
        assert_eq!(doc.layers[0].base.border.miter_limit,4.0);
        assert_eq!(doc.active_artboard_name, "Artboard 1");
        assert!(doc.validate().is_ok());
    }

    #[test]
    fn legacy_projects_default_to_an_empty_guide_list() {
        let raw=r##"{"format":"icon-studio","version":2,"document":{"name":"Legacy","canvas_size":512},"layers":[]}"##;
        let doc:IconDocument=serde_json::from_str(raw).unwrap();
        assert!(doc.guides.is_empty());
        assert!(doc.validate().is_ok());
    }

    #[test]
    fn document_guides_are_validated_and_persisted() {
        let mut doc=IconDocument::starter();
        doc.guides.push(CanvasGuide{id:"guide-1".into(),axis:"vertical".into(),position:0.25,locked:false});
        assert!(doc.validate().is_ok());
        let encoded=serde_json::to_string(&doc).unwrap();
        let restored:IconDocument=serde_json::from_str(&encoded).unwrap();
        assert_eq!(restored.guides,doc.guides);
        doc.guides[0].position=1.5;
        assert!(doc.validate().is_err());
        doc.guides[0].position=0.5;
        doc.guides[0].axis="diagonal".into();
        assert!(doc.validate().is_err());
    }

    #[test]
    fn legacy_projects_default_to_no_review_annotations() {
        let raw=r##"{"format":"icon-studio","version":2,"document":{"name":"Legacy","canvas_size":512},"layers":[]}"##;
        let doc:IconDocument=serde_json::from_str(raw).unwrap();
        assert!(doc.annotations.is_empty());
        assert!(doc.validate().is_ok());
    }

    #[test]
    fn review_annotations_round_trip_and_allow_orphaned_layer_anchors() {
        let mut doc=IconDocument::starter();
        let board_id=doc.active_artboard_id.clone();
        doc.annotations.push(ReviewAnnotation{
            id:"note-1".into(),body:"Check the silhouette".into(),target_artboard_id:board_id,
            target_layer_id:Some("deleted-layer-id".into()),x:0.5,y:0.5,
            created_at:"2026-12-31T00:00:00Z".into(),updated_at:"2026-12-31T00:00:00Z".into(),resolved:false,
        });
        assert!(doc.validate().is_ok());
        let encoded=serde_json::to_string(&doc).unwrap();
        let restored:IconDocument=serde_json::from_str(&encoded).unwrap();
        assert_eq!(restored.annotations,doc.annotations);
        restored.validate().unwrap();
    }

    #[test]
    fn review_annotations_reject_invalid_text_coordinates_and_artboards() {
        let mut doc=IconDocument::starter();
        let board_id=doc.active_artboard_id.clone();
        doc.annotations.push(ReviewAnnotation{
            id:"note-1".into(),body:" ".into(),target_artboard_id:board_id,
            target_layer_id:None,x:0.5,y:0.5,created_at:String::new(),updated_at:String::new(),resolved:false,
        });
        assert!(doc.validate().is_err());
        doc.annotations[0].body="Valid".into();
        doc.annotations[0].x=1.5;
        assert!(doc.validate().is_err());
        doc.annotations[0].x=0.5;
        doc.annotations[0].target_artboard_id="deleted-board".into();
        assert!(doc.validate().is_ok());
    }

    #[test]
    fn custom_path_and_radial_gradient_validate() {
        let mut doc=IconDocument::starter();
        doc.layers[0].base.shape="path".into();
        doc.layers[0].base.custom_path="M 72 72 L 440 72 L 256 440 Z".into();
        doc.layers[0].base.fill.gradient=Some(Gradient {
            kind:"radial".into(), angle:0.0, center_x:0.4, center_y:0.3, radius:0.6,
            stops:vec![GradientStop{position:0.0,color:"#FFFFFF".into()},GradientStop{position:1.0,color:"#243B80".into()}]
        });
        assert!(doc.validate().is_ok());
    }

    #[test]
    fn path_markup_rejects_injection_characters() {
        let mut doc=IconDocument::starter();
        doc.layers[0].base.shape="path".into();
        doc.layers[0].base.custom_path=r#"M 1 2 Z" onload="alert(1)" "#.into();
        assert!(doc.validate().is_err());
    }

    #[test]
    fn groups_require_adjacent_members_and_matching_references() {
        let mut doc=IconDocument::starter();
        doc.layers.push(Layer::default());
        let group_id=new_id();
        doc.layers[0].group_id=Some(group_id.clone());
        doc.layers[1].group_id=Some(group_id.clone());
        doc.groups.push(Group{id:group_id,name:"Pair".into(),visible:true,locked:false,opacity:1.0,transform:Transform::default(),
            layer_ids:doc.layers.iter().map(|layer|layer.id.clone()).collect()});
        assert!(doc.validate().is_ok());
        doc.layers[1].group_id=None;
        assert!(doc.validate().is_err());
    }

    #[test]
    fn artboards_are_independently_validated() {
        let mut doc=IconDocument::starter();
        doc.artboards.push(Artboard{id:new_id(),name:"Store listing".into(),canvas_size:1024,background:None,selected:None,layers:Vec::new(),groups:Vec::new()});
        assert!(doc.validate().is_ok());
        doc.artboards[0].canvas_size=8;
        assert!(doc.validate().is_err());
    }

    #[test]
    fn duplicate_active_and_saved_artboard_ids_are_repaired() {
        let mut doc=IconDocument::starter();
        doc.artboards.push(Artboard{
            id:doc.active_artboard_id.clone(),name:"Duplicate snapshot".into(),canvas_size:512,
            background:None,selected:None,layers:Vec::new(),groups:Vec::new(),
        });
        doc.repair_duplicate_ids();
        assert_ne!(doc.active_artboard_id,doc.artboards[0].id);
        assert!(doc.validate().is_ok());
    }

    #[test]
    fn shared_color_styles_validate_and_round_trip_with_layer_links() {
        let mut doc=IconDocument::starter();
        let style=SharedColorStyle{id:"style-primary".into(),name:"Primary".into(),kind:"fill".into(),color:"#123456".into()};
        doc.color_styles.push(style);
        doc.layers[0].fill_style_id=Some("style-primary".into());
        assert!(doc.validate().is_ok());
        let restored:IconDocument=serde_json::from_str(&serde_json::to_string(&doc).unwrap()).unwrap();
        assert_eq!(restored.color_styles[0].name,"Primary");
        assert_eq!(restored.layers[0].fill_style_id.as_deref(),Some("style-primary"));
        doc.layers[0].stroke_style_id=Some("style-primary".into());
        assert!(doc.validate().is_err());
        doc.layers[0].stroke_style_id=None;
        doc.color_styles[0].color="not-a-color".into();
        assert!(doc.validate().is_err());
    }

    #[test]
    fn miter_limit_is_bounded_and_round_trips() {
        let mut doc=IconDocument::starter();
        doc.layers[0].base.border.miter_limit=12.5;
        assert!(doc.validate().is_ok());
        let restored:IconDocument=serde_json::from_str(&serde_json::to_string(&doc).unwrap()).unwrap();
        assert_eq!(restored.layers[0].base.border.miter_limit,12.5);
        doc.layers[0].base.border.miter_limit=0.5;assert!(doc.validate().is_err());
        doc.layers[0].base.border.miter_limit=24.0;assert!(doc.validate().is_err());
    }

    #[test]
    fn invalid_canvas_is_rejected() {
        let mut doc=IconDocument::starter(); doc.document.canvas_size=4; assert!(doc.validate().is_err());
    }
    #[test]
    fn malformed_color_is_rejected() {
        let mut doc=IconDocument::starter(); doc.layers[0].base.fill.color="not-a-color".into(); assert!(doc.validate().is_err());
    }

    #[test]
    fn path_parser_rejects_incomplete_and_non_path_data() {
        let mut doc=IconDocument::starter();
        doc.layers[0].base.shape="path".into();
        doc.layers[0].base.custom_path="M 10 10 L".into();
        assert!(doc.validate().is_err());
        doc.layers[0].base.custom_path="L 10 10".into();
        assert!(doc.validate().is_err());
    }

    #[test]
    fn gradient_stops_must_be_ordered() {
        let mut doc=IconDocument::starter();
        let gradient=doc.layers[0].base.fill.gradient.as_mut().unwrap();
        gradient.stops=vec![
            GradientStop{position:0.8,color:"#FFFFFF".into()},
            GradientStop{position:0.2,color:"#000000".into()},
        ];
        assert!(doc.validate().is_err());
    }

    #[test]
    fn document_metadata_has_bounded_lengths() {
        let mut doc=IconDocument::starter();
        doc.document.author="x".repeat(121);
        assert!(doc.validate().is_err());
        doc.document.author.clear();
        doc.document.name="   ".into();
        assert!(doc.validate().is_err());
    }

    #[test]
    fn duplicate_legacy_ids_are_repaired() {
        let mut doc=IconDocument::starter(); doc.layers.push(doc.layers[0].clone());
        doc.repair_duplicate_ids();
        assert_ne!(doc.layers[0].id,doc.layers[1].id);
        assert!(doc.validate().is_ok());
    }
}
