# Reads exported maps back in Godot, and takes pictures. It goes in an empty test project, with the .glb, .tmj, sheet
# and map JSON of each map in res://maps under one name. check/README.md says how to run it.
extends SceneTree

const STEPS: Array[Vector2i] = [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0)]
# Four spots of each square must agree. None is the middle, where two of Godot's joined shapes may meet.
const SPOTS: Array[Vector2] = [Vector2(0.23, 0.31), Vector2(0.71, 0.27), Vector2(0.33, 0.77), Vector2(0.79, 0.69)]

func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute("res://out")
	for file in DirAccess.get_files_at("res://maps"):
		if file.get_extension() != "json": continue
		var name := file.get_basename()
		var json: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://maps/" + file))
		if ResourceLoader.exists("res://maps/%s.glb" % name):
			save(name + "-glb", await in_3d(name, json, load("res://maps/%s.glb" % name)))
		if ResourceLoader.exists("res://maps/%s.tmj" % name):
			save(name + "-tmj", await in_2d(name, json, load("res://maps/%s.tmj" % name)))
		print("CHECK ", name)
	quit()

func save(name: String, found: Dictionary) -> void:
	found.tool = "Godot " + Engine.get_version_info().string
	FileAccess.open("res://out/%s.json" % name, FileAccess.WRITE).store_string(JSON.stringify(found))

func view(size: Vector2i) -> SubViewport:
	var port := SubViewport.new()
	port.size = size
	port.own_world_3d = true
	port.world_2d = World2D.new()
	port.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(port)
	return port

func shoot(port: SubViewport, name: String) -> void:
	for i in 4: await process_frame
	await RenderingServer.frame_post_draw
	port.get_texture().get_image().save_png("res://out/%s.png" % name)

func in_3d(name: String, json: Dictionary, scene: PackedScene) -> Dictionary:
	var w := int(json.width)
	var h := int(json.height)
	var port := view(Vector2i(w * 32, h * 32))
	port.msaa_3d = Viewport.MSAA_4X
	var top := scene.instantiate()
	port.add_child(top)
	var map := top.find_child("map", true, false) if top.name != "map" else top
	for group in ["floor", "walls", "corners", "doorways"]:
		for mesh in map.get_node(group).find_children("*", "MeshInstance3D", true, false):
			mesh.create_trimesh_collision()
			# The beam of a doorway hangs over floor, so it doesn't count from above.
			if group == "doorways": (mesh.get_child(-1) as StaticBody3D).collision_layer = 2
	for i in 3: await physics_frame
	var space := port.find_world_3d().direct_space_state
	var first := map.get_node("floor").get_child(0) as Node3D
	var size := first.global_position.x / (int(first.name.split("_")[1]) + 0.5)
	var at := func(x: int, y: int, up: float) -> Vector3: return Vector3((x + 0.5) * size, up, (y + 0.5) * size)

	var floor_rows: Array[String] = []
	var sides := []
	for y in h:
		var row := ""
		for x in w:
			var hit := space.intersect_ray(PhysicsRayQueryParameters3D.create(at.call(x, y, 100), at.call(x, y, -100), 1))
			row += "." if hit and absf(hit.position.y) < 0.25 * size else "#"
			sides.append(STEPS.map(func(d: Vector2i) -> bool:
				return not space.intersect_ray(PhysicsRayQueryParameters3D.create(
					at.call(x, y, 0.5 * size), at.call(x + d.x, y + d.y, 0.5 * size))).is_empty()))
		floor_rows.append(row)

	var names := []
	for group in ["rooms", "doors", "jobs"]:
		for node: Node3D in map.get_node(group).get_children():
			names.append("%s %s %s %s" % [node.name, node.global_position.x / size, node.global_position.z / size, node.get_meta("extras", {})])

	var sun := DirectionalLight3D.new()
	sun.light_color = Color(1, 0.92, 0.82)
	sun.light_energy = 0.65
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 400
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	port.add_child(sun)
	sun.look_at_from_position(Vector3(-0.45, 1, -0.3), Vector3.ZERO)
	var sky := WorldEnvironment.new()
	sky.environment = Environment.new()
	sky.environment.background_mode = Environment.BG_COLOR
	sky.environment.background_color = Color("#17141c")
	sky.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	sky.environment.ambient_light_color = Color(0.75, 0.72, 0.82)
	sky.environment.ambient_light_energy = 0.45
	port.add_child(sky)

	var middle := Vector3(w, 0, h) * size / 2
	var camera := Camera3D.new()
	camera.far = 2000
	port.add_child(camera)
	camera.set_orthogonal(h * size, 0.1, 500)
	camera.look_at_from_position(middle + Vector3.UP * 100, middle, Vector3.FORWARD)
	await shoot(port, name + "-glb-top")
	port.size = Vector2i(1600, 1300)
	camera.set_perspective(30, 0.5, 2000)
	fit(camera, map.get_node("walls").get_children().map(func(n: Node3D) -> Vector3: return n.global_position), middle, 1600.0 / 1300)
	await shoot(port, name + "-glb-angle")
	port.queue_free()
	return {"floor": floor_rows, "sides": sides, "names": names}

# Moves the camera until the whole map just fits the picture.
func fit(camera: Camera3D, feet: Array, look: Vector3, aspect: float) -> void:
	var back := Vector3(0, tan(deg_to_rad(50)), 1).normalized().rotated(Vector3.UP, deg_to_rad(28))
	var far := 150.0
	for i in 12:
		camera.look_at_from_position(look + back * far, look)
		var seen := Rect2()
		for p: Vector3 in feet:
			for up in [0, 4]:
				var q: Vector3 = camera.global_transform.affine_inverse() * (p + Vector3.UP * up)
				var on: Vector2 = Vector2(q.x / aspect, q.y) / -q.z / tan(deg_to_rad(15))
				seen = Rect2(on, Vector2.ZERO) if seen == Rect2() else seen.expand(on)
		var half := tan(deg_to_rad(15)) * far
		look += camera.global_basis.x * seen.get_center().x * half * aspect
		look += Vector3.UP.cross(camera.global_basis.x) * seen.get_center().y * half / back.y
		far *= maxf(seen.size.x, seen.size.y) / 2 / 0.93
	camera.look_at_from_position(look + back * far, look)

func in_2d(name: String, json: Dictionary, scene: PackedScene) -> Dictionary:
	var w := int(json.width)
	var h := int(json.height)
	var map := scene.instantiate()
	var above := int(map.get_meta("rows_above"))
	var floor_layer := map.find_child("floor", true, false) as TileMapLayer
	var size := floor_layer.tile_set.tile_size.x
	var port := view(Vector2i(w, h + above) * size * 2)
	port.canvas_transform = Transform2D.IDENTITY.scaled(Vector2(2, 2))
	port.add_child(map)
	for i in 3: await physics_frame
	var space := port.world_2d.direct_space_state
	var floor_rows: Array[String] = []
	var solid: Array[String] = []
	for y in h:
		var row := ""
		var hard := ""
		for x in w:
			row += "." if floor_layer.get_cell_source_id(Vector2i(x, y + above)) >= 0 else "#"
			var hits := 0
			for spot in SPOTS:
				var query := PhysicsPointQueryParameters2D.new()
				query.position = (Vector2(x, y + above) + spot) * size
				if not space.intersect_point(query).is_empty(): hits += 1
			hard += {0: ".", 4: "#"}.get(hits, "?")
		floor_rows.append(row)
		solid.append(hard)
	var names := []
	for group in ["rooms", "jobs", "doors"]:
		for node: Node2D in map.find_child(group, true, false).get_children():
			var data := {}
			for key in node.get_meta_list(): data[key] = node.get_meta(key)
			names.append("%s (%s) %s %s %s" % [node.name, node.get_class(), node.global_position.x / size, node.global_position.y / size - above, data])
	await shoot(port, name + "-tmj")
	port.queue_free()
	return {"floor": floor_rows, "solid": solid, "names": names}
