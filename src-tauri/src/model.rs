use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use thiserror::Error;
use uuid::Uuid;

fn default_format() -> String { "icon-studio".to_owned() }
fn default_version() -> u32 { 1 }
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

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct IconDocument {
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
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DocumentMeta {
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
        Self { name: default_name(), author: String::new(), created_at: default_now(),
            modified_at: default_now(), canvas_size: default_canvas(), background: None }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Layer {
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
    pub base: BaseShape,
    #[serde(default)]
    pub overlay: Overlay,
    #[serde(default)]
    pub effects: Effects,
}
impl Default for Layer {
    fn default() -> Self {
        Self { id: new_id(), name: default_layer_name(), visible: true, locked: false,
            opacity: 1.0, base: BaseShape::default(), overlay: Overlay::default(),
            effects: Effects::default() }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BaseShape {
    #[serde(default = "default_shape")]
    pub shape: String,
    #[serde(default)]
    pub fill: Fill,
    #[serde(default)]
    pub border: Border,
    #[serde(default)]
    pub padding: Padding,
}
impl Default for BaseShape {
    fn default() -> Self { Self { shape: default_shape(), fill: Fill::default(), border: Border::default(), padding: Padding::default() } }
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
    #[serde(default = "default_angle")]
    pub angle: f32,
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
}
impl Default for Border { fn default() -> Self { Self { width: 0.0, color: default_white() } } }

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
}
impl Default for Overlay {
    fn default() -> Self {
        Self { kind: default_overlay_kind(), text: String::new(), glyph: default_glyph(),
            symbol: default_symbol(), file_path: String::new(), color: default_overlay_color(),
            font_family: String::new(), bold: true, scale: 0.5, offset_x: 0.0, offset_y: 0.0, opacity: 1.0 }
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
    fn default() -> Self { Self { enabled: false, offset_x: 0.0, offset_y: 0.04, blur: 0.06, color: default_black(), opacity: 0.35 } }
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
        Self {
            format: default_format(), version: 1,
            document: DocumentMeta { name: "New Icon".into(), ..DocumentMeta::default() },
            selected: Some(0),
            layers: vec![Layer {
                name: "Background".into(),
                base: BaseShape {
                    shape: "squircle".into(),
                    fill: Fill { color: "#6D8DFF".into(), gradient: Some(Gradient {
                        angle: 135.0, stops: vec![
                            GradientStop { position: 0.0, color: "#8B5CF6".into() },
                            GradientStop { position: 1.0, color: "#2563EB".into() },
                        ]
                    })},
                    ..BaseShape::default()
                },
                ..Layer::default()
            }]
        }
    }

    pub fn repair_duplicate_ids(&mut self) {
        let mut seen = HashSet::new();
        for layer in &mut self.layers {
            if layer.id.is_empty() || !seen.insert(layer.id.clone()) {
                layer.id = new_id();
                seen.insert(layer.id.clone());
            }
        }
    }

    pub fn validate(&self) -> Result<(), ModelError> {
        if self.format != "icon-studio" { return Err(ModelError::Format(self.format.clone())); }
        if self.version > 1 { return Err(ModelError::Version(self.version)); }
        if !(16..=2048).contains(&self.document.canvas_size) {
            return Err(ModelError::Invalid("Canvas size must be between 16 and 2048 pixels".into()));
        }
        if self.document.name.chars().count() > 120 {
            return Err(ModelError::Invalid("Document name cannot exceed 120 characters".into()));
        }
        if self.layers.len() > 200 { return Err(ModelError::Invalid("A document can contain at most 200 layers".into())); }
        if self.selected.is_some_and(|i| i >= self.layers.len()) {
            return Err(ModelError::Invalid("Selected layer index is outside the layer stack".into()));
        }
        if let Some(background) = &self.document.background { validate_fill(background, "document.background")?; }
        let mut ids = HashSet::new();
        for (index, layer) in self.layers.iter().enumerate() {
            let label = format!("layers[{index}]");
            if layer.id.is_empty() || !ids.insert(layer.id.as_str()) {
                return Err(ModelError::Invalid(format!("{label}.id must be unique and non-empty")));
            }
            if !["none","rounded","square","circle","squircle","diamond","hexagon","star","badge"].contains(&layer.base.shape.as_str()) {
                return Err(ModelError::Invalid(format!("{label} has an unsupported shape: {}",layer.base.shape)));
            }
            if !["none","text","glyph","symbol","file"].contains(&layer.overlay.kind.as_str()) {
                return Err(ModelError::Invalid(format!("{label} has an unsupported overlay kind")));
            }
            if layer.overlay.kind == "symbol" && !["sparkle","plus","minus","cross","check","dot"].contains(&layer.overlay.symbol.as_str()) {
                return Err(ModelError::Invalid(format!("{label} has an unsupported built-in symbol")));
            }
            check_range(layer.opacity,0.0,1.0,&format!("{label}.opacity"))?;
            check_range(layer.base.padding.amount,0.0,0.45,&format!("{label}.base.padding"))?;
            check_range(layer.base.border.width,0.0,0.25,&format!("{label}.base.border.width"))?;
            validate_fill(&layer.base.fill,&format!("{label}.base.fill"))?;
            check_color(&layer.base.border.color)?;
            check_color(&layer.overlay.color)?;
            check_range(layer.overlay.scale,0.05,1.0,&format!("{label}.overlay.scale"))?;
            check_range(layer.overlay.opacity,0.0,1.0,&format!("{label}.overlay.opacity"))?;
            check_range(layer.overlay.offset_x,-0.5,0.5,&format!("{label}.overlay.offset_x"))?;
            check_range(layer.overlay.offset_y,-0.5,0.5,&format!("{label}.overlay.offset_y"))?;
            if layer.overlay.kind == "text" && layer.overlay.text.chars().count() > 3 {
                return Err(ModelError::Invalid(format!("{label} text overlay exceeds the v1 limit of three characters")));
            }
            if layer.overlay.kind == "file" && layer.overlay.file_path.trim().is_empty() {
                return Err(ModelError::Invalid(format!("{label} file overlay has no asset path")));
            }
            check_range(layer.effects.transform.rotation,-180.0,180.0,&format!("{label}.transform.rotation"))?;
            check_range(layer.effects.transform.scale,0.1,2.0,&format!("{label}.transform.scale"))?;
            check_range(layer.effects.transform.offset_x,-0.5,0.5,&format!("{label}.transform.offset_x"))?;
            check_range(layer.effects.transform.offset_y,-0.5,0.5,&format!("{label}.transform.offset_y"))?;
            check_range(layer.effects.shadow.offset_x,-0.5,0.5,&format!("{label}.shadow.offset_x"))?;
            check_range(layer.effects.shadow.offset_y,-0.5,0.5,&format!("{label}.shadow.offset_y"))?;
            check_range(layer.effects.shadow.blur,0.0,0.5,&format!("{label}.shadow.blur"))?;
            check_range(layer.effects.shadow.opacity,0.0,1.0,&format!("{label}.shadow.opacity"))?;
            check_color(&layer.effects.shadow.color)?;
        }
        Ok(())
    }

    pub fn touch(&mut self) { self.document.modified_at = chrono::Utc::now().to_rfc3339(); }
}

fn validate_fill(fill: &Fill, label: &str) -> Result<(), ModelError> {
    check_color(&fill.color)?;
    if let Some(gradient) = &fill.gradient {
        if gradient.stops.len() < 2 { return Err(ModelError::Invalid(format!("{label} gradient needs at least two stops"))); }
        if !gradient.angle.is_finite() { return Err(ModelError::Invalid(format!("{label} gradient angle is not finite"))); }
        for stop in &gradient.stops {
            check_range(stop.position,0.0,1.0,"gradient stop position")?;
            check_color(&stop.color)?;
        }
    }
    Ok(())
}
fn check_range(value: f32, min: f32, max: f32, label: &str) -> Result<(), ModelError> {
    if !value.is_finite() || value < min || value > max {
        return Err(ModelError::Invalid(format!("{label} must be between {min} and {max}")));
    }
    Ok(())
}
fn check_color(value: &str) -> Result<(), ModelError> {
    let digits = value.strip_prefix('#').unwrap_or("");
    if !matches!(digits.len(), 3 | 6 | 8) || !digits.chars().all(|c| c.is_ascii_hexdigit()) {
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
    fn legacy_v1_project_deserializes_with_defaults() {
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
        assert!(doc.validate().is_ok());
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
    fn duplicate_legacy_ids_are_repaired() {
        let mut doc=IconDocument::starter(); doc.layers.push(doc.layers[0].clone());
        doc.repair_duplicate_ids();
        assert_ne!(doc.layers[0].id,doc.layers[1].id);
        assert!(doc.validate().is_ok());
    }
}