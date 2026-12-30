use geo::{BooleanOps, Coord, LineString, MultiPolygon, Polygon};

type Coordinates = Vec<Vec<Vec<[f64; 2]>>>;

fn decode(value: Coordinates) -> Result<MultiPolygon<f64>, String> {
    let mut count = 0usize;
    let mut polygons = Vec::new();
    for polygon in value {
        let mut rings = Vec::new();
        for ring in polygon {
            count += ring.len();
            if count > 100_000 || ring.len() < 4 || ring.iter().flatten().any(|n| !n.is_finite() || n.abs() > 1e7) {
                return Err("Invalid polygon coordinates".into());
            }
            let mut points: Vec<Coord<f64>> = ring.into_iter().map(|[x,y]| Coord {x,y}).collect();
            if points.first() != points.last() { points.push(points[0]); }
            rings.push(LineString::new(points));
        }
        if rings.is_empty() { continue; }
        let exterior = rings.remove(0);
        polygons.push(Polygon::new(exterior, rings));
    }
    Ok(MultiPolygon::new(polygons))
}

#[tauri::command]
pub fn combine_shapes(operation: String, geometries: Vec<Coordinates>) -> Result<Coordinates, String> {
    if !(2..=200).contains(&geometries.len()) { return Err("Select 2–200 shapes".into()); }
    let mut iter = geometries.into_iter();
    let mut result = decode(iter.next().unwrap())?;
    for geometry in iter {
        let next = decode(geometry)?;
        result = match operation.as_str() {
            "union" => result.union(&next),
            "difference" => result.difference(&next),
            "intersection" => result.intersection(&next),
            "xor" => result.xor(&next),
            _ => return Err("Unknown Boolean operation".into()),
        };
    }
    let ring = |line: &LineString<f64>| line.0.iter().map(|c| [c.x,c.y]).collect::<Vec<_>>();
    Ok(result.0.iter().map(|p| {
        let mut rings = vec![ring(p.exterior())];
        rings.extend(p.interiors().iter().map(ring));
        rings
    }).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn square(x:f64) -> Coordinates {
        vec![vec![vec![[x,0.0],[x+10.0,0.0],[x+10.0,10.0],[x,10.0],[x,0.0]]]]
    }
    #[test]
    fn operations_return_geometry() {
        assert_eq!(combine_shapes("union".into(),vec![square(0.0),square(5.0)]).unwrap().len(),1);
        assert_eq!(combine_shapes("intersection".into(),vec![square(0.0),square(20.0)]).unwrap().len(),0);
        assert!(combine_shapes("other".into(),vec![square(0.0),square(5.0)]).is_err());
    }
}
