import { fixedTower, type RetryStormState } from "../sim/retryStorm";
import {
	modules,
	missionMap, type Level,
	type Point,
} from "./campaign";

type Ctx = CanvasRenderingContext2D;
const circle = (ctx: Ctx, x: number, y: number, r: number) => {
	ctx.beginPath();
	ctx.arc(x, y, r, 0, Math.PI * 2);
};
function polygon(
	ctx: Ctx,
	x: number,
	y: number,
	points: number,
	r: number,
	angle = 0,
) {
	ctx.beginPath();
	for (let i = 0; i < points; i++) {
		const a = angle + (i * Math.PI * 2) / points;
		const px = x + Math.cos(a) * r,
			py = y + Math.sin(a) * r;
		if (i === 0) ctx.moveTo(px, py);
		else ctx.lineTo(px, py);
	}
	ctx.closePath();
}
function path(ctx: Ctx, points: readonly Point[]) {
	ctx.beginPath();
	for (const [i, p] of points.entries()) {
		if (i === 0) ctx.moveTo(p.x, p.y);
		else ctx.lineTo(p.x, p.y);
	}
}
function mapLayer(c: Ctx, level: Level, seed: number) {
	const {route,routeLength,positionAt} = missionMap(level, seed);
	c.fillStyle = "#172d3a";
	c.fillRect(0, 0, 800, 352);
	c.strokeStyle = "#213d49";
	c.lineWidth = 1;
	for (let x = 8; x < 800; x += 24) {
		c.beginPath();
		c.moveTo(x, 0);
		c.lineTo(x, 352);
		c.stroke();
	}
	for (let y = 9; y < 352; y += 24) {
		c.beginPath();
		c.moveTo(0, y);
		c.lineTo(800, y);
		c.stroke();
	}
	// Service conduits trace the occupied terrain; markings never represent simulated traffic.
	for (const [x, y, w, h] of [
		[19, 24, 107, 50],
		[248, 29, 162, 31],
		[500, 29, 72, 37],
		[650, 30, 116, 68],
		[24, 284, 87, 41],
		[202, 253, 55, 80],
		[519, 285, 57, 48],
		[661, 289, 93, 38],
	]) {
		c.fillStyle = "#213b46";
		c.strokeStyle = "#44606a";
		c.lineWidth = 1.5;
		c.beginPath();
		c.roundRect(x, y, w, h, 6);
		c.fill();
		c.stroke();
		c.fillStyle = "#304c55";
		for (let slat = x + 7; slat < x + w - 5; slat += 8)
			c.fillRect(slat, y + 6, 3, h - 12);
	}
	c.lineCap = "round";
	c.lineJoin = "round";
	for (const [width, color] of [
		[42, "#0f1b29"],
		[36, "#62727b"],
		[33, "#273848"],
		[23, "#314759"],
	] as const) {
		c.strokeStyle = color;
		c.lineWidth = width;
		path(c, route);
		c.stroke();
	}
	c.setLineDash([4, 12]);
	c.strokeStyle = "#82919b";
	c.lineWidth = 1.7;
	path(c, route);
	c.stroke();
	c.setLineDash([]);
	for (let d = 42; d < routeLength; d += 158) {
		const p = positionAt(d),
			n = positionAt(d + 1);
		c.save();
		c.translate(p.x, p.y);
		c.rotate(Math.atan2(n.y - p.y, n.x - p.x));
		c.strokeStyle = "#bec9bd";
		c.beginPath();
		c.moveTo(-3, -4);
		c.lineTo(2, 0);
		c.lineTo(-3, 4);
		c.stroke();
		c.restore();
	}
	c.fillStyle = "#a6c4ce";
	c.font = "600 13px system-ui";
	c.fillText("Вход", 9, route[0].y - 26);
	c.textAlign = "right";
	c.fillText("Шлюз", 790, route[route.length - 1].y - 27);
	c.textAlign = "left";
	c.fillStyle = "#e8b988";
	for (const x of [780, 789, 798]) c.fillRect(x, route[route.length - 1].y - 20, 4, 39);
}
export function paintBoard(
	canvas: HTMLCanvasElement,
	s: RetryStormState,
	selected: number | null,
	ratio: number,
	blend: number,
) {
	const rect = canvas.getBoundingClientRect();
	if (!rect.width || !rect.height) return;
	const w = Math.round(rect.width * ratio),
		h = Math.round(rect.height * ratio);
	if (canvas.width !== w || canvas.height !== h) {
		canvas.width = w;
		canvas.height = h;
	}
	const c = canvas.getContext("2d");
	if (!c) return;
	c.setTransform(w / 800, 0, 0, h / 352, 0, 0);
	mapLayer(c, s.level, s.seed);
	const {pads, positionAt} = missionMap(s.level, s.seed);
	if (selected !== null && s.towers[selected]) {
		const t = s.towers[selected]!,
			p = pads[selected];
		c.fillStyle = modules[t.kind].color + "12";
		c.strokeStyle = modules[t.kind].color + "88";
		c.lineWidth = 1.6;
		c.setLineDash([5, 6]);
		circle(c, p.x, p.y, modules[t.kind].range);
		c.fill();
		c.stroke();
		c.setLineDash([]);
	}
	for (const [i, p] of pads.entries()) {
		const t = s.towers[i],
			col = t ? modules[t.kind].color : "#879ca7";
		c.save();
		c.translate(p.x, p.y);
		c.lineWidth = i === selected ? 3 : 1.5;
		c.strokeStyle = i === selected ? "#fff1c2" : col;
		c.fillStyle = t ? "#152a36" : "#233d48";
		polygon(c, 0, 0, 6, t ? 25 : 21, Math.PI / 6);
		c.fill();
		c.stroke();
		c.fillStyle = col;
		c.textAlign = "center";
		if (!t) {
			c.font = "500 25px system-ui";
			c.fillText("+", 0, 7);
		} else if (
			t.kind === "worker" ||
			t.kind === "priority" ||
			t.kind === "batch"
		) {
			const beam = s.beams.find((b) => b.slot === i);
			const angle = beam
				? Math.atan2(beam.y - p.y, beam.x - p.x)
				: i % 2
					? -0.65
					: 0.65;
			c.save();
			c.rotate(angle);
			c.strokeStyle = "#0b1722";
			c.fillStyle = col;
			c.lineWidth = 2;
			if (t.kind === "batch") {
				for (const offset of [-6, 1]) {
					c.fillRect(1, offset, 20, 5);
					c.strokeRect(1, offset, 20, 5);
				}
			} else {
				const len = t.kind === "priority" ? 26 : 20;
				c.fillRect(0, -3, len, 6);
				c.strokeRect(0, -3, len, 6);
			}
			polygon(c, 0, 0, 6, t.kind === "batch" ? 11 : 9, Math.PI / 6);
			c.fill();
			c.stroke();
			c.fillStyle = "#3c5965";
			circle(c, 0, 0, 3.5);
			c.fill();
			c.restore();
		} else {
			c.font = "bold 27px system-ui";
			c.fillText(modules[t.kind].glyph, 0, 9);
		}
		if (t && t.heat > 0) {
			c.fillStyle = "#11202a";
			c.fillRect(-17, 14, 34, 4);
			c.fillStyle =
				t.offline > s.tick ? "#ff8274" : t.heat > 72 ? "#ffad71" : "#62dfbb";
			c.fillRect(-17, 14, (34 * t.heat) / 100, 4);
		}
		if (t && t.offline > s.tick) {
			c.strokeStyle = "#ff705f";
			c.lineWidth = 3;
			c.setLineDash([3, 4]);
			circle(c, 0, 0, 27);
			c.stroke();
			c.setLineDash([]);
			c.fillStyle = "#ffbd96";
			c.font = "bold 13px system-ui";
			c.fillText("!", 20, -15);
		}
		c.fillStyle = "#dbeaf0";
		c.font = "600 12px ui-monospace,monospace";
		c.fillText(String.fromCharCode(65 + i), 0, 39);
		if (i === fixedTower && s.tick === 0) {
			c.fillStyle = "#b6c8d1";
			c.font = "10px system-ui";
			c.fillText("штатный", 0, 53);
		}
		c.restore();
	}
	for (const b of s.beams) {
		const start = pads[b.slot];
		c.globalAlpha = Math.max(0.1, (b.until - s.tick) / 4) * 0.9;
		c.strokeStyle = modules[b.kind].color;
		c.lineWidth = 3;
		c.beginPath();
		c.moveTo(start.x, start.y);
		c.lineTo(b.x, b.y);
		c.stroke();
		circle(c, b.x, b.y, 4 + (4 - b.until + s.tick) * 2);
		c.lineWidth = 1.5;
		c.stroke();
	}
	c.globalAlpha = 1;
	for (const p of s.packets) {
		const pos = blend ? positionAt(p.distance + blend * p.speed) : p.pos;
		const x = pos.x,
			y = pos.y + (p.copy ? 5 : -4);
		const zoom = Math.max(1, 540 / rect.width);
		c.save();
		c.translate(x, y);
		c.scale(zoom, zoom);
		c.translate(-x, -y);
		const color = p.copy ? "#ffa679" : p.total > 5 ? "#efb1ff" : "#91e6ff";
		c.fillStyle = "#11212d";
		c.strokeStyle = color;
		c.lineWidth = p.copy ? 3 : 2.6;
		if (p.copy) {
			circle(c, x, y, 11);
			c.fill();
			c.stroke();
			circle(c, x + 2, y - 2, 7.3);
			c.stroke();
		} else {
			polygon(c, x, y, p.total > 5 ? 6 : 4, p.total > 5 ? 14 : 12, 0);
			c.fill();
			c.stroke();
		}
		c.fillStyle = color;
		c.textAlign = "center";
		c.font = "bold 10px ui-monospace,monospace";
		c.fillText(String(p.key % 100), x, y + 3);
		if (p.work < p.total) {
			c.fillStyle = "#122531";
			c.fillRect(x - 9, y + 13, 18, 3);
			c.fillStyle = color;
			c.fillRect(x - 9, y + 13, (18 * Math.max(0, p.work)) / p.total, 3);
		}
		c.restore();
	}
	c.textAlign = "left";
}
