// Reads exported maps back in Unity, and takes pictures. It goes in Assets/Editor of an empty test project, with
// the .glb, .tmx, sheet and map JSON of each map in Assets/Maps under one name. check/README.md says how to run it.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using SuperTiled2Unity;
using UnityEditor;
using UnityEngine;
using UnityEngine.Tilemaps;

public static class Check
{
    [Serializable] class MapJson { public int width; public int height; public string[] floor; }
    [Serializable] class Blocked { public bool[] sides; }
    [Serializable] class Found { public string tool; public string[] floor; public string[] solid; public Blocked[] sides; public string[] names; }

    static string Out => Path.GetFullPath("Out");

    public static void Run()
    {
        Directory.CreateDirectory(Out);
        foreach (var json in Directory.GetFiles("Assets/Maps", "*.json"))
        {
            var name = Path.GetFileNameWithoutExtension(json);
            var map = JsonUtility.FromJson<MapJson>(File.ReadAllText(json));
            var glb = AssetDatabase.LoadAssetAtPath<GameObject>($"Assets/Maps/{name}.glb");
            if (glb) Save(name + "-glb", In3D(name, map, glb));
            var tmx = AssetDatabase.LoadAssetAtPath<GameObject>($"Assets/Maps/{name}.tmx");
            if (tmx) Save(name + "-tmx", In2D(name, map, tmx));
            Debug.Log($"CHECK {name}: glb {(glb ? "imported" : "MISSING")}, tmx {(tmx ? "imported" : "MISSING")}");
        }
    }

    static void Save(string name, Found found)
    {
        found.tool = $"Unity {Application.unityVersion}";
        File.WriteAllText(Path.Combine(Out, name + ".json"), JsonUtility.ToJson(found));
    }

    static Found In3D(string name, MapJson json, GameObject prefab)
    {
        var map = UnityEngine.Object.Instantiate(prefab);
        var all = map.GetComponentsInChildren<Transform>().ToList();
        Transform Named(string n) => all.First(t => t.name == n);
        foreach (var group in new[] { "floor", "walls", "corners", "doorways" })
            foreach (var mesh in Named(group).GetComponentsInChildren<MeshFilter>())
            {
                mesh.gameObject.AddComponent<MeshCollider>().sharedMesh = mesh.sharedMesh;
                // The beam of a doorway hangs over floor, so it doesn't count from above.
                if (group == "doorways") mesh.gameObject.layer = 4;
            }
        Debug.Log($"CHECK {name}: the top node is called {prefab.name}, and a room has " + string.Join(", ", Named("room_0").GetComponents<Component>().Select(c => c.GetType().Name)));
        Physics.SyncTransforms();

        // Unity's x runs the other way from glTF's, so one floor piece tells the size and direction of x.
        var first = Named("floor").GetChild(0);
        var parts = first.name.Split('_');
        var step = first.position.x / (int.Parse(parts[1]) + 0.5f);
        var size = Mathf.Abs(step);
        Vector3 At(int x, int y, float up) => new Vector3((x + 0.5f) * step, up, (y + 0.5f) * size);

        var found = new Found { floor = new string[json.height], sides = new Blocked[json.width * json.height] };
        var floorGroup = Named("floor");
        for (var y = 0; y < json.height; y++)
        {
            var row = "";
            for (var x = 0; x < json.width; x++)
            {
                var hit = Physics.Raycast(At(x, y, 100), Vector3.down, out var first1, 200, ~(1 << 4));
                row += hit && Mathf.Abs(first1.point.y) < 0.08f * size ? "." : "#";
                var sides = new[] { (0, -1), (1, 0), (0, 1), (-1, 0) }.Select(d =>
                    Physics.Raycast(At(x, y, 0.5f * size), new Vector3(d.Item1 * Mathf.Sign(step), 0, d.Item2), size));
                found.sides[y * json.width + x] = new Blocked { sides = sides.ToArray() };
            }
            found.floor[y] = row;
        }
        found.names = new[] { "rooms", "doors", "jobs" }.SelectMany(g => Named(g).Cast<Transform>())
            .Select(t => $"{t.name} {(t.position.x / step).ToString("0.##")} {(t.position.z / size).ToString("0.##")}").ToArray();

        var sun = new GameObject("sun").AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.shadows = LightShadows.Soft;
        sun.color = new Color(1, 0.92f, 0.82f);
        sun.intensity = 0.65f;
        sun.transform.rotation = Quaternion.LookRotation(new Vector3(-0.45f, -1, 0.3f));
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(0.5f, 0.48f, 0.55f);
        QualitySettings.shadowDistance = 400;
        QualitySettings.shadowResolution = ShadowResolution.VeryHigh;
        QualitySettings.antiAliasing = 8;

        var middle = new Vector3(json.width * step / 2, 0, json.height * size / 2);
        var camera = NewCamera(new Color(0.09f, 0.08f, 0.11f));
        camera.orthographic = true;
        camera.orthographicSize = json.height * size / 2;
        camera.transform.SetPositionAndRotation(middle + Vector3.up * 100, Quaternion.LookRotation(Vector3.down, Vector3.back));
        Shoot(camera, json.width * 32, json.height * 32, name + "-glb-top");

        camera.orthographic = false;
        camera.fieldOfView = 30;
        var back = (Quaternion.Euler(0, 28 * Mathf.Sign(step), 0) * new Vector3(0, Mathf.Tan(50 * Mathf.Deg2Rad), 1)).normalized;
        Fit(camera, Named("walls").Cast<Transform>().Select(t => t.position), middle, back, 1600f / 1300);
        Shoot(camera, 1600, 1300, name + "-glb-angle");

        foreach (var o in new[] { map, sun.gameObject, camera.gameObject }) UnityEngine.Object.DestroyImmediate(o);
        return found;
    }

    /// Four spots of a square must agree on whether it is solid.
    static string Solid(Vector3 middle, float size)
    {
        var spots = new[] { (-0.27f, -0.19f), (0.21f, -0.23f), (-0.17f, 0.27f), (0.29f, 0.19f) };
        var hits = spots.Count(s => Physics2D.OverlapPointAll(middle + new Vector3(s.Item1, s.Item2) * size).Any(c => !c.isTrigger));
        return hits == 4 ? "#" : hits == 0 ? "." : "?";
    }

    static Found In2D(string name, MapJson json, GameObject prefab)
    {
        var map = UnityEngine.Object.Instantiate(prefab);
        Physics2D.SyncTransforms();
        var layers = map.GetComponentsInChildren<Tilemap>().ToDictionary(t => t.name);
        var above = map.GetComponentsInChildren<SuperCustomProperties>().SelectMany(p => p.m_Properties)
            .Where(p => p.m_Name == "rows_above").Select(p => int.Parse(p.m_Value)).First();
        var walls = layers["walls"];
        walls.CompressBounds();
        Vector3Int Cell(int x, int y) => new Vector3Int(walls.cellBounds.xMin + x, walls.cellBounds.yMax - 1 - y - above, 0);
        // The importer hangs each tile on the corner of its cell, so GetCellCenterWorld would give that corner.
        Vector3 Middle(int x, int y) => walls.CellToWorld(Cell(x, y)) + walls.layoutGrid.cellSize / 2;

        var found = new Found { floor = new string[json.height], solid = new string[json.height] };
        for (var y = 0; y < json.height; y++)
        {
            found.floor[y] = string.Concat(Enumerable.Range(0, json.width).Select(x => layers["floor"].HasTile(Cell(x, y)) ? "." : "#"));
            found.solid[y] = string.Concat(Enumerable.Range(0, json.width).Select(x => Solid(Middle(x, y), walls.layoutGrid.cellSize.x)));
        }
        var step = Middle(1, 0).x - Middle(0, 0).x;
        var corner = Middle(0, 0) + new Vector3(-step / 2, step / 2);
        found.names = map.GetComponentsInChildren<SuperObject>().Select(o =>
        {
            var p = (o.transform.position - corner) / step;
            var more = o.GetComponent<SuperCustomProperties>();
            return $"{o.m_TiledName} {p.x.ToString("0.##")} {(-p.y).ToString("0.##")} " +
                string.Join(" ", more.m_Properties.Select(q => $"{q.m_Name}={q.m_Value}"));
        }).ToArray();

        var camera = NewCamera(Color.black);
        camera.orthographic = true;
        camera.orthographicSize = (json.height + above) * step / 2;
        camera.transform.position = corner + new Vector3(json.width * step / 2, above * step - camera.orthographicSize, -10);
        QualitySettings.antiAliasing = 0;
        Shoot(camera, json.width * 32, (json.height + above) * 32, name + "-tmx");
        foreach (var o in new[] { map, camera.gameObject }) UnityEngine.Object.DestroyImmediate(o);
        return found;
    }

    /// Moves the camera until the whole map just fits the picture.
    static void Fit(Camera camera, IEnumerable<Vector3> feet, Vector3 look, Vector3 back, float aspect)
    {
        var points = feet.SelectMany(p => new[] { p, p + Vector3.up * 4 }).ToArray();
        var far = 150f;
        camera.aspect = aspect;
        for (var i = 0; i < 12; i++)
        {
            camera.transform.position = look + back * far;
            camera.transform.LookAt(look);
            var seen = points.Select(camera.WorldToViewportPoint).ToArray();
            float left = seen.Min(p => p.x), right = seen.Max(p => p.x), low = seen.Min(p => p.y), high = seen.Max(p => p.y);
            var tall = 2 * Mathf.Tan(camera.fieldOfView / 2 * Mathf.Deg2Rad) * far;
            look += camera.transform.right * ((left + right) / 2 - 0.5f) * tall * aspect;
            look += Vector3.Cross(camera.transform.right, Vector3.up) * ((low + high) / 2 - 0.5f) * tall / back.y;
            far *= Mathf.Max(right - left, high - low) / 0.93f;
        }
        camera.transform.position = look + back * far;
        camera.transform.LookAt(look);
    }

    static Camera NewCamera(Color background)
    {
        var camera = new GameObject("camera").AddComponent<Camera>();
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = background;
        camera.farClipPlane = 2000;
        return camera;
    }

    static void Shoot(Camera camera, int width, int height, string name)
    {
        var target = new RenderTexture(width, height, 24) { antiAliasing = Mathf.Max(1, QualitySettings.antiAliasing) };
        camera.targetTexture = target;
        camera.Render();
        RenderTexture.active = target;
        var picture = new Texture2D(width, height, TextureFormat.RGB24, false);
        picture.ReadPixels(new Rect(0, 0, width, height), 0, 0);
        File.WriteAllBytes(Path.Combine(Out, name + ".png"), picture.EncodeToPNG());
        RenderTexture.active = null;
        camera.targetTexture = null;
    }
}
