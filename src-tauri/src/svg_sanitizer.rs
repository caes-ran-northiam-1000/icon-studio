use resvg::usvg::roxmltree::Document;

const SVG_NAMESPACE: &str = "http://www.w3.org/2000/svg";
const XLINK_NAMESPACE: &str = "http://www.w3.org/1999/xlink";
const XMLNS_NAMESPACE: &str = "http://www.w3.org/2000/xmlns/";
const FORBIDDEN_TAGS: &[&str] = &[
    "script", "foreignobject", "iframe", "object", "embed", "audio", "video",
    "animate", "animatemotion", "animatetransform", "set",
];

fn safe_css(value: &str) -> bool {
    let lower = value.to_ascii_lowercase();
    if lower.contains("@import")
        || lower.contains("javascript:")
        || lower.contains("file:")
        || lower.contains("expression(")
    {
        return false;
    }
    let mut remaining = lower.as_str();
    while let Some(index) = remaining.find("url(") {
        let after = remaining[index + 4..].trim_start();
        let after = after.strip_prefix('\\'').or_else(|| after.strip_prefix('"')).unwrap_or(after);
        if !after.starts_with('#') {
            return false;
        }
        remaining = &remaining[index + 4..];
    }
    true
}

/// Validate an SVG before it enters the managed asset library or render pipeline.
///
/// The parser checks XML structure and namespaces. Active elements, event
/// attributes and external references are rejected rather than partially
/// rewritten, preserving the source document when it is safe.
pub fn validate_svg(source: &str, max_bytes: usize) -> Result<(), String> {
    if source.len() > max_bytes {
        return Err(format!("SVG exceeds the {max_bytes}-byte import limit"));
    }
    let lower = source.to_ascii_lowercase();
    if lower.contains("<!doctype")
        || lower.contains("<!entity")
        || lower.contains("<?xml-stylesheet")
    {
        return Err("SVG document declarations and processing instructions are not allowed".into());
    }
    let document = Document::parse(source).map_err(|error| format!("SVG XML is invalid: {error}"))?;
    let root = document.root_element();
    if root.tag_name().name().to_ascii_lowercase() != "svg" {
        return Err("SVG root element is missing".into());
    }
    if root.tag_name().namespace().is_some_and(|namespace| namespace != SVG_NAMESPACE) {
        return Err("SVG root uses an unsupported XML namespace".into());
    }

    for node in document.descendants().filter(|node| node.is_element()) {
        let tag = node.tag_name();
        let name = tag.name().to_ascii_lowercase();
        if FORBIDDEN_TAGS.contains(&name.as_str()) {
            return Err(format!("SVG contains a disallowed element: {name}"));
        }
        if tag.namespace().is_some_and(|namespace| namespace != SVG_NAMESPACE) {
            return Err(format!("SVG contains an element from a foreign namespace: {name}"));
        }

        if name == "style" {
            let css = node.text().unwrap_or_default();
            if !safe_css(css) {
                return Err("SVG stylesheet contains an external or active reference".into());
            }
        }

        for attribute in node.attributes() {
            let attribute_name = attribute.name().to_ascii_lowercase();
            let namespace = attribute.namespace();
            if namespace == Some(XMLNS_NAMESPACE) || attribute_name == "xmlns" {
                continue;
            }
            if attribute_name.starts_with("on") {
                return Err(format!("SVG contains a disallowed event attribute: {attribute_name}"));
            }
            if attribute_name == "href" {
                let value = attribute.value().trim();
                if !value.starts_with('#') {
                    return Err("SVG external image and document references are not allowed".into());
                }
            }
            if attribute_name == "style" && !safe_css(attribute.value()) {
                return Err("SVG style attribute contains an external or active reference".into());
            }
            let value = attribute.value().to_ascii_lowercase();
            if value.contains("javascript:")
                || value.contains("file:")
                || value.contains("data:text")
                || (value.contains("url(") && !safe_css(&value))
            {
                return Err("SVG contains an unsafe resource reference".into());
            }
            if namespace == Some(XLINK_NAMESPACE) && attribute_name == "href" {
                let value = attribute.value().trim();
                if !value.starts_with('#') {
                    return Err("SVG external xlink references are not allowed".into());
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_normal_vector_svg_and_local_references() {
        let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><defs><clipPath id="clip"><circle cx="8" cy="8" r="7"/></clipPath></defs><path d="M0 0 L10 10" clip-path="url(#clip)"/><use xlink:href="#clip"/></svg>"##;
        assert!(validate_svg(svg, 1024).is_ok());
    }

    #[test]
    fn rejects_event_handlers_and_script_nodes() {
        assert!(validate_svg(r#"<svg xmlns="http://www.w3.org/2000/svg"><path onload="alert(1)" d="M0 0"/></svg>"#, 1024).is_err());
        assert!(validate_svg(r#"<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>"#, 1024).is_err());
    }

    #[test]
    fn rejects_external_and_css_references() {
        assert!(validate_svg(r#"<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.invalid/a.png"/></svg>"#, 1024).is_err());
        assert!(validate_svg(r#"<svg xmlns="http://www.w3.org/2000/svg"><path style="fill:url(https://example.invalid/a.svg#x)" d="M0 0"/></svg>"#, 1024).is_err());
    }

    #[test]
    fn rejects_xml_entities_and_non_svg_roots() {
        assert!(validate_svg("<!DOCTYPE svg [<!ENTITY x SYSTEM 'file:///etc/passwd'>]><svg/>", 2048).is_err());
        assert!(validate_svg("<html/>", 1024).is_err());
    }

    #[test]
    fn enforces_size_limit() {
        assert!(validate_svg("<svg/>", 2).is_err());
    }
}