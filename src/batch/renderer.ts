import {
	bin,
	entrance,
	HEIGHT,
	muzzle,
	receiver,
	railEnd,
	stations,
	WIDTH,
	type Point,
} from "./input";
import type { BatchGroup } from "./levelConfig";

export const pigments = {
	blue: {
		light: "#affbff",
		fill: "#40d0ee",
		dark: "#11829e",
		ink: "#083445",
		mark: "●",
		name: "Статистика",
	},
	amber: {
		light: "#ffdf9a",
		fill: "#ffc04c",
		dark: "#b57023",
		ink: "#4c3115",
		mark: "▲",
		name: "Остатки",
	},
	pink: {
		light: "#ffd6f2",
		fill: "#fa83b8",
		dark: "#aa467c",
		ink: "#531a40",
		mark: "■",
		name: "Уведомления",
	},
};
export type Chip = { id: string; group: BatchGroup; fraction: number };
export type Scene = {
	chips: Chip[];
	head: number;
	selected: string[];
	runs: string[][];
	target: Point | null;
	shotGroup?: BatchGroup;
	aimSize: number;
	match: { ids: string[]; depth: number } | null;
	longest: number;
	progress: number | null;
	processing: number;
	lost: number;
	paused: boolean;
};
export type Particle = {
	kind: "shot" | "send" | "loss" | "ack";
	start: number;
	from: Point;
	to: Point;
	group: BatchGroup;
	count: number;
};
const tau = Math.PI * 2;
function circle(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	r: number,
	color: string,
) {
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.arc(x, y, r, 0, tau);
	ctx.fill();
}
function label(
	ctx: CanvasRenderingContext2D,
	text: string,
	x: number,
	y: number,
	color: string,
	size = 9,
	align: CanvasTextAlign = "left",
) {
	ctx.font = "bold " + size + "px ui-monospace,monospace";
	ctx.textAlign = align;
	ctx.fillStyle = color;
	ctx.fillText(text, x, y);
}
function box(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
	fill: string,
	stroke?: string,
) {
	ctx.beginPath();
	ctx.roundRect(x, y, w, h, r);
	ctx.fillStyle = fill;
	ctx.fill();
	if (stroke) {
		ctx.strokeStyle = stroke;
		ctx.lineWidth = 1;
		ctx.stroke();
	}
}
function mark(ctx: CanvasRenderingContext2D, p: Point, g: BatchGroup) {
	ctx.fillStyle = pigments[g].ink;
	ctx.beginPath();
	if (g === "blue") {
		ctx.arc(p.x, p.y, 6.6, 0, tau);
		ctx.fill();
		circle(ctx, p.x, p.y, 2.7, pigments[g].light);
	} else if (g === "amber") {
		ctx.moveTo(p.x, p.y - 8);
		ctx.lineTo(p.x + 8, p.y + 6);
		ctx.lineTo(p.x - 8, p.y + 6);
		ctx.fill();
	} else box(ctx, p.x - 6.5, p.y - 6.5, 13, 13, 2, pigments[g].ink);
}
function chip(
	ctx: CanvasRenderingContext2D,
	p: Point,
	g: BatchGroup,
	fraction: number,
	r = 16,
	now = 0,
	reduced = false,
) {
	const c = pigments[g];
	ctx.save();
	ctx.translate(p.x, p.y);
	ctx.scale(r / 16, r / 16);
	circle(ctx, 0, 3, 16, "#080f1a");
	circle(ctx, 0, 0, 16, c.dark);
	circle(ctx, 0, -1.8, 14.7, c.fill);
	ctx.strokeStyle = c.light;
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.arc(-0.5, -1.5, 12.9, 3.65, 5.2);
	ctx.stroke();
	mark(ctx, { x: 0, y: -1 }, g);
	ctx.lineWidth = 2.4;
	ctx.strokeStyle = "#42546b";
	ctx.beginPath();
	ctx.arc(0, 0, 19, 0, tau);
	ctx.stroke();
	if (fraction > 0) {
		ctx.strokeStyle = fraction <= 0.3 ? "#ffae56" : c.light;
		ctx.beginPath();
		ctx.arc(0, 0, 19, -Math.PI / 2, -Math.PI / 2 + tau * Math.min(1, fraction));
		ctx.stroke();
	}
	if (fraction <= 0.1) {
		ctx.globalAlpha = reduced ? 1 : 0.84 + 0.16 * Math.cos(now / 220);
		circle(ctx, 12, -13, 7, "#ff754f");
		label(ctx, "!", 12, -9.5, "#29170e", 10, "center");
	}
	ctx.restore();
}
const track = new Path2D(
	"M -22 48 H 278 C 351 48 351 158 278 158 H 103 C 29 158 29 268 103 268 H 308",
);
function drawPlate(ctx: CanvasRenderingContext2D) {
	ctx.fillStyle = "#25232d";
	ctx.fillRect(0, 0, WIDTH, HEIGHT);
	for (let x = 5; x < WIDTH; x += 12)
		for (let y = 5; y < HEIGHT; y += 12) circle(ctx, x, y, 0.65, "#46414b");
	const panels = [
		[13, 10],
		[328, 14],
		[13, 311],
		[333, 310],
	];
	for (const [x, y] of panels) {
		circle(ctx, x, y, 3.1, "#0e1725");
		ctx.strokeStyle = "#857c74";
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(x - 1.1, y + 1.1);
		ctx.lineTo(x + 1.1, y - 1.1);
		ctx.stroke();
	}
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	for (const [width, color] of [
		[36, "#15141c"],
		[32, "#cbac77"],
		[28, "#635546"],
		[21, "#282732"],
	] as const) {
		ctx.lineWidth = width;
		ctx.strokeStyle = color;
		ctx.stroke(track);
	}
	ctx.save();
	ctx.lineWidth = 9;
	ctx.strokeStyle = "#4a4750";
	ctx.setLineDash([2, 9]);
	ctx.stroke(track);
	ctx.restore();
	for (const [x, y, dir] of [
		[186, 53, 1],
		[188, 162, -1],
		[192, 272, 1],
	]) {
		ctx.save();
		ctx.translate(x, y - 5);
		ctx.scale(dir, 1);
		ctx.strokeStyle = "#b4aa9a";
		ctx.lineWidth = 1.6;
		ctx.beginPath();
		ctx.moveTo(-4, -3);
		ctx.lineTo(0, 0);
		ctx.lineTo(-4, 3);
		ctx.stroke();
		ctx.restore();
	}
	// Panel bolts, a pair of buffer rails and a worker intake cut into the plate.
	for (const [x, y, length] of [[219, 96, 50]]) {
		ctx.strokeStyle = "#5d554f";
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(x + 8, y - 7);
		ctx.lineTo(x + length, y - 7);
		ctx.stroke();
		circle(ctx, x + length + 3, y - 7, 2, "#8c7b63");
	}
	// The flat portion inside the second bend holds the belt occupancy scale.
	box(ctx, 93, 194, 139, 35, 4, "#27252d", "#696053");
	label(ctx, "На дорожке", 100, 206, "#d6cbb8", 9);
	label(ctx, "Вход", 24, 17, "#e5d7bd", 9);
	// Screen-printed hazard stripes and panel vents belong to the machine housing.
	ctx.save();
	ctx.transform(1, 0, -0.55, 1, 0, 0);
	for (let i = 0; i < 9; i++) {
		ctx.fillStyle = i % 2 ? "#263247" : "#bd9556";
		ctx.fillRect(82 + i * 4, 92, 3, 4);
	}
	ctx.restore();
	for (let i = 0; i < 5; i++) box(ctx, 244 + i * 6, 203, 3, 10, 1, "#514951");
}
let plate: HTMLCanvasElement | undefined;
function plateImage() {
	if (plate) return plate;
	plate = document.createElement("canvas");
	plate.width = WIDTH * 2;
	plate.height = HEIGHT * 2;
	const ctx = plate.getContext("2d")!;
	ctx.scale(2, 2);
	drawPlate(ctx);
	return plate;
}
function machine(ctx: CanvasRenderingContext2D, scene: Scene) {
	const count = scene.chips.length;
	label(ctx, count + "/" + stations.length, 225, 206, "#ffda88", 10, "right");
	for (let i = 0; i < stations.length; i++) {
		ctx.fillStyle = i < count ? "#ffd16d" : "#514952";
		ctx.fillRect(100 + i * 9, 213, 7, 7);
	}
	const { x, y } = receiver;
	box(ctx, x - 26, y - 24, 52, 50, 8, "#0c1421", "#5b697b");
	box(ctx, x - 23, y - 21, 46, 40, 6, "#36455a", "#6c7e8c");
	box(ctx, x - 19, y - 16, 38, 30, 4, "#111c2a");
	ctx.save();
	ctx.translate(x, y - 2);
	ctx.strokeStyle = scene.progress === null ? "#7d94a2" : "#a3f392";
	ctx.lineWidth = 2.2;
	ctx.beginPath();
	ctx.moveTo(-9, -6);
	ctx.lineTo(0, -10);
	ctx.lineTo(9, -6);
	ctx.lineTo(9, 5);
	ctx.lineTo(0, 10);
	ctx.lineTo(-9, 5);
	ctx.closePath();
	ctx.moveTo(-9, -6);
	ctx.lineTo(0, -1.5);
	ctx.lineTo(9, -6);
	ctx.moveTo(0, -1.5);
	ctx.lineTo(0, 10);
	ctx.stroke();
	ctx.restore();
	box(ctx, x - 19, y + 19, 38, 3, 1, "#101a29");
	if (scene.progress !== null)
		box(ctx, x - 19, y + 19, Math.max(1, 38 * scene.progress), 3, 1, "#a7ef94");
	label(ctx, "Обработчик", x, y + 38, "#e5d7bd", 8, "center");
	const nearEdge = scene.head >= stations.length - 2;
	box(
		ctx,
		railEnd.x - 12,
		railEnd.y - 17,
		27,
		34,
		5,
		nearEdge ? "#b94632" : "#362a32",
		nearEdge ? "#ffd08d" : "#e29c76",
	);
	label(
		ctx,
		nearEdge ? "!" : "»",
		railEnd.x,
		railEnd.y + 5,
		nearEdge ? "#fff2d2" : "#ffba88",
		15,
		"center",
	);
	label(
		ctx,
		"Край ленты",
		railEnd.x,
		railEnd.y + 33,
		nearEdge ? "#ffce99" : "#f3b68f",
		9,
		"center",
	);
	if (scene.processing)
		label(ctx, "×" + scene.processing, x + 19, y - 27, "#c7f3ac", 10, "center");
	if (scene.lost) {
		box(ctx, bin.x - 20, bin.y - 9, 43, 17, 4, "#372938", "#a56565");
		label(
			ctx,
			"!  " + scene.lost,
			bin.x + 1,
			bin.y + 3,
			"#ffae95",
			10,
			"center",
		);
	}
}
function sample(from: Point, to: Point, t: number, lift: number) {
	return {
		x: from.x + (to.x - from.x) * t,
		y: from.y + (to.y - from.y) * t - lift * Math.sin(t * Math.PI),
	};
}
function drawFx(
	ctx: CanvasRenderingContext2D,
	fx: Particle,
	now: number,
	reduced: boolean,
) {
	const t =
		(now - fx.start) /
		(fx.kind === "shot" ? 150 : fx.kind === "loss" ? 550 : 420);
	if (t < 0 || t >= 1) return;
	ctx.save();
	const p = reduced
		? fx.to
		: sample(fx.from, fx.to, t, fx.kind === "shot" ? 25 : 14);
	ctx.globalAlpha = t > 0.8 ? (1 - t) * 5 : 1;
	if (fx.kind === "ack") {
		label(ctx, "✓ +" + fx.count, p.x, p.y, "#cbffac", 13, "center");
	}
	if (fx.kind === "shot") chip(ctx, p, fx.group, 1, 14, now, reduced);
	if (fx.kind === "loss") {
		box(ctx, p.x - 8, p.y - 8, 16, 16, 4, "#994b44");
		label(ctx, "!", p.x, p.y + 4, "#ffe4c9", 12, "center");
		ctx.strokeStyle = "#ffdbb1";
		ctx.beginPath();
		ctx.moveTo(p.x - 6, p.y - 7);
		ctx.lineTo(p.x - 3, p.y - 2);
		ctx.lineTo(p.x - 6, p.y + 2);
		ctx.stroke();
	}
	if (fx.kind === "send") {
		box(
			ctx,
			p.x - 13,
			p.y - 9,
			26,
			18,
			4,
			pigments[fx.group].dark,
			pigments[fx.group].light,
		);
		label(ctx, "×" + fx.count, p.x, p.y + 4, "#fff", 10, "center");
		if (!reduced)
			for (let i = 0; i < Math.min(14, fx.count * 3); i++) {
				const angle = i * 2.39996;
				circle(
					ctx,
					fx.from.x + Math.cos(angle) * (13 + 22 * t),
					fx.from.y + Math.sin(angle) * (13 + 22 * t),
					2.2 * (1 - t),
					pigments[fx.group].light,
				);
			}
	}
	ctx.restore();
}
export function paintBoard(
	ctx: CanvasRenderingContext2D,
	scene: Scene,
	positions: Map<string, Point>,
	fx: Particle[],
	now: number,
	reduced: boolean,
) {
	ctx.drawImage(plateImage(), 0, 0, WIDTH, HEIGHT);
	machine(ctx, scene);
	const byId = new Map(scene.chips.map((c) => [c.id, c]));
	for (const ids of scene.runs) {
		if (ids.length < 3) continue;
		const points = ids
			.map((id) => positions.get(id))
			.filter((p): p is Point => !!p);
		if (!points.length) continue;
		const c = pigments[byId.get(ids[0])!.group];
		ctx.save();
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.beginPath();
		ctx.moveTo(points[0].x, points[0].y);
		for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
		ctx.strokeStyle = c.fill;
		ctx.globalAlpha = 0.75;
		ctx.lineWidth = 47;
		ctx.stroke();
		ctx.strokeStyle = c.ink;
		ctx.globalAlpha = 1;
		ctx.lineWidth = 44;
		ctx.stroke();
		ctx.restore();
		const p = points[Math.floor((points.length - 1) / 2)];
		box(ctx, p.x - 16, p.y - 34, 32, 13, 5, c.dark);
		label(ctx, "×" + ids.length, p.x, p.y - 24, "#fff", 10, "center");
	}
	const angle = scene.target
		? Math.atan2(scene.target.y - muzzle.y, scene.target.x - muzzle.x)
		: -Math.PI / 2;
	ctx.save();
	ctx.translate(muzzle.x, muzzle.y);
	ctx.rotate(angle);
	circle(ctx, 0, 2, 22, "#101726");
	circle(ctx, 0, 0, 19, "#937a52");
	box(ctx, 3, -8, 28, 16, 4, "#35313a", "#ffd16d");
	if (scene.shotGroup) chip(ctx, { x: 0, y: 0 }, scene.shotGroup, 1, 12);
	ctx.restore();
	if (scene.target) {
		const target = scene.target;
		ctx.save();
		ctx.setLineDash([3, 6]);
		ctx.lineWidth = 1.7;
		ctx.strokeStyle = "#ffda88";
		ctx.beginPath();
		ctx.moveTo(muzzle.x, muzzle.y);
		ctx.lineTo(target.x, target.y);
		ctx.stroke();
		ctx.restore();
	}
	for (const c of scene.chips) {
		const p = positions.get(c.id);
		if (!p) continue;
		const shooting = fx.some(
			(f) =>
				f.kind === "shot" &&
				f.group === c.group &&
				now < f.start + 150 &&
				Math.hypot(p.x - f.to.x, p.y - f.to.y) < 1,
		);
		if (!reduced && shooting) continue;
		chip(ctx, p, c.group, c.fraction, 16, now, reduced);
		if (scene.selected.includes(c.id)) {
			ctx.strokeStyle = "#ffedc3";
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc(p.x, p.y, 22.2, 0, tau);
			ctx.stroke();
		}
	}
	if (scene.target && scene.shotGroup) {
		const c = pigments[scene.shotGroup];
		const p = scene.target;
		circle(ctx, p.x, p.y, 10, "#101a27");
		ctx.strokeStyle = c.light;
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(p.x, p.y, 10, 0, tau);
		ctx.stroke();
		label(ctx, "+", p.x, p.y + 4, c.light, 15, "center");
	}
	if (scene.match) {
		ctx.save();
		ctx.strokeStyle = "#ffdf94";
		ctx.lineWidth = 2.4;
		ctx.setLineDash([5, 4]);
		for (const id of scene.match.ids) {
			const p = positions.get(id);
			if (!p) continue;
			ctx.beginPath();
			ctx.arc(p.x, p.y, 23, 0, tau);
			ctx.stroke();
		}
		ctx.restore();
	}
	if (scene.target || scene.match || scene.longest > 1) {
		const text = scene.target
			? scene.aimSize >= 3
				? "Батч ×" + scene.aimSize
				: "Вставка"
			: scene.match
				? "Волна " + scene.match.depth + "  ×" + scene.match.ids.length
				: "Каскад ×" + scene.longest;
		box(ctx, 138, 302, 84, 17, 5, "#30293b", "#986d49");
		label(ctx, text, 180, 314, "#ffe3a2", 10, "center");
	}
	for (const part of fx) drawFx(ctx, part, now, reduced);
}
export const logicalPoints = (s: Scene) =>
	new Map(
		s.chips.map((c, i) => [
			c.id,
			stations[s.head - s.chips.length + 1 + i] ?? entrance,
		]),
	);
