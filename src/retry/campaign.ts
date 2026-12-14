export type Level = 1 | 2 | 3;
export type Kind = keyof typeof modules;
export type Point = { x: number; y: number };

export const modules = {
	worker: {
		name: "Обработчик",
		glyph: "⌁",
		price: 4,
		range: 113,
		color: "#88d9ff",
		level: 1,
		description:
			"Снимает 2 единицы работы с ближайшего к шлюзу пакета. Серия выстрелов нагревает башню.",
	},
	dedup: {
		name: "Дедупликатор",
		glyph: "≡",
		price: 3,
		range: 87,
		color: "#8aefb2",
		level: 1,
		description:
			"Склеивает соседние попытки с одним ID. Первая продолжает путь и даёт общий ответ клиенту.",
	},
	cooler: {
		name: "Радиатор",
		glyph: "❄",
		price: 3,
		range: 169,
		color: "#67e1ed",
		level: 1,
		description:
			"Охлаждает стреляющие башни в своём круге каждый такт. От перегрева клиент посылает копию.",
	},
	batch: {
		name: "Батчер",
		glyph: "▦",
		price: 5,
		range: 108,
		color: "#ffd083",
		level: 2,
		description:
			"Одним залпом снимает 2 единицы работы с каждого пакета в плотной группе. Быстро нагревается.",
	},
	cache: {
		name: "Кэш ответов",
		glyph: "◈",
		price: 3,
		range: 91,
		color: "#c9b5ff",
		level: 2,
		description:
			"Убирает копию уже выполненной заявки, если ответ получен за последние 6 секунд. Ставь после обработчика.",
	},
	backoff: {
		name: "Backoff",
		glyph: "↻",
		price: 3,
		range: 91,
		color: "#fba7c3",
		level: 2,
		description:
			"Для прошедшего клиента разносит новые повторы во времени. Отложенная попытка отменяется, если уже есть ответ.",
	},
	priority: {
		name: "Приоритет",
		glyph: "⌖",
		price: 5,
		range: 151,
		color: "#ffa18a",
		level: 3,
		description:
			"Снимает до 5 единиц за попадание. Целится в тяжёлые оригиналы и пропускает повторы.",
	},
	relay: {
		name: "Ускоритель",
		glyph: "ϟ",
		price: 4,
		range: 169,
		color: "#f5e889",
		level: 3,
		description:
			"Соседние башни стреляют вдвое чаще и тратят больше тепла на залп. Радиатор удерживает эту связку от перегрева.",
	},
} as const;

export const route: readonly Point[] = [
	{ x: 0, y: 203 },
	{ x: 76, y: 203 },
	{ x: 76, y: 256 },
	{ x: 177, y: 256 },
	{ x: 177, y: 93 },
	{ x: 291, y: 93 },
	{ x: 291, y: 200 },
	{ x: 380, y: 200 },
	{ x: 380, y: 306 },
	{ x: 489, y: 306 },
	{ x: 489, y: 102 },
	{ x: 611, y: 102 },
	{ x: 611, y: 250 },
	{ x: 729, y: 250 },
	{ x: 729, y: 165 },
	{ x: 800, y: 165 },
];
export const pads: readonly Point[] = [
	{ x: 119, y: 172 },
	{ x: 230, y: 164 },
	{ x: 322, y: 267 },
	{ x: 433, y: 153 },
	{ x: 552, y: 172 },
	{ x: 666, y: 176 },
];
const segments = route
	.slice(1)
	.map((p, i) => ({
		from: route[i],
		to: p,
		length: Math.hypot(p.x - route[i].x, p.y - route[i].y),
	}));
export const routeLength = segments.reduce((n, s) => n + s.length, 0);
export function positionAt(distance: number): Point {
	let rest = Math.max(0, distance);
	for (const { from, to, length } of segments) {
		if (rest <= length)
			return {
				x: from.x + ((to.x - from.x) * rest) / length,
				y: from.y + ((to.y - from.y) * rest) / length,
			};
		rest -= length;
	}
	return route[route.length - 1];
}
export const inReach = (a: Point, b: Point, r: number) =>
	(a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= r * r;

export const missions = {
	1: { title: "Первые дубли", waves: 2, credits: 8, shield: 8, goal: 0.7 },
	2: { title: "Пиковый трафик", waves: 2, credits: 12, shield: 8, goal: 0.75 },
	3: {
		title: "Каскад тайм-аутов",
		waves: 3,
		credits: 15,
		shield: 9,
		goal: 0.8,
	},
} as const;

export type Arrival = {
	tick: number;
	id: number;
	work: number;
	speed: number;
	echo: number;
};
export function forecast(level: Level, wave: number, seed: number): Arrival[] {
	// Each wave uses its own seed. Deployment never changes the incoming workload.
	let rng = ((seed >>> 0) ^ ((wave + 1) * 73693) ^ (level * 65537)) >>> 0;
	const random = () => {
		rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
		return rng / 4294967296;
	};
	const count = 6 + level * 2 + wave * 2;
	return Array.from({ length: count }, (_, i) => {
		const burst =
			level >= 2
				? Math.floor(i / 3) * (level === 3 ? 18 : 24) + (i % 3) * 3
				: i * (wave ? 10 : 13);
		return {
			tick: 1 + burst,
			id: wave * 100 + i + 1,
			work: level === 3 && i % 4 === 2 ? 8 : 3 + Number(random() > 0.58),
			speed: 13 + Math.floor(random() * 3),
			echo:
				i % 3 === 0 || (level > 1 && i % 3 === 1)
					? 3 + Math.floor(random() * 2)
					: 0,
		};
	});
}
