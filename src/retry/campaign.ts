export const retryLevels = [1, 2, 3, 4, 5, 6] as const;
export type Level = typeof retryLevels[number];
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
function createMap(route: readonly Point[], pads: readonly Point[]) {
const segments = route
	.slice(1)
	.map((p, i) => ({
		from: route[i],
		to: p,
		length: Math.hypot(p.x - route[i].x, p.y - route[i].y),
	}));
const routeLength = segments.reduce((n, s) => n + s.length, 0);
function positionAt(distance: number): Point {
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
return {route, pads, routeLength, positionAt};
}
function shiftedMap(heights: number[], platforms: number[], flip = false) {
	const path = route.map((p,i) => ({x:p.x, y:heights[Math.floor(i / 2)]}));
	const slots = pads.map((p,i) => ({x:p.x, y:platforms[i]}));
	const transform = (p: Point) => ({x:p.x, y:flip ? 352 - p.y : p.y});
	return createMap(path.map(transform), slots.map(transform));
}
const heights = [203,256,93,200,306,102,250,165];
const platforms = pads.map(p => p.y);
export const maps = {
	1: createMap(route, pads),
	2: shiftedMap(heights, platforms, true),
	3: shiftedMap(heights.map(y => y - 18), platforms.map(y => y - 18)),
	4: shiftedMap([220,90,265,95,250,105,240,165],[168,182,170,183,172,170]),
	5: shiftedMap([95,260,170,75,270,180,85,170],[185,224,124,170,220,135]),
	6: shiftedMap([185,72,265,120,282,75,255,130],[135,187,202,192,185,172]),
};
// Variants keep the route budget and pair a different firing angle with each slot.
const mapVariants = Object.fromEntries(retryLevels.map(level => {
	const base = maps[level];
	return [level, [base, ...[-1, 1].map(direction => {
		const path = base.route.map((p,i) => ({x:p.x, y:p.y + direction * (i % 4 < 2 ? 14 : -14)}));
		const slots = base.pads.map((p,i) => ({x:p.x + direction * (i % 2 ? 12 : -12), y:p.y}));
		[slots[0], slots[4]] = [slots[4], slots[0]];
		if (direction > 0) [slots[1], slots[5]] = [slots[5], slots[1]];
		return createMap(path, slots);
	})]];
})) as Record<Level, (typeof maps[1])[]>;
export const missionMap = (level: Level, seed: number) => mapVariants[level][(seed >>> 12) % 3];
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
	4: { title: "Новая версия клиента", waves: 3, credits: 19, shield: 10, goal: 0.80 },
	5: { title: "Платёжный шлюз", waves: 3, credits: 21, shield: 10, goal: 0.84 },
	6: { title: "День распродажи", waves: 4, credits: 24, shield: 11, goal: 0.86 },
} as const;

const events = {
	open: {title:"Открытие сервиса", detail:"Клиенты подключаются по очереди.", group:1, heavy:0, echo:3},
	sale: {title:"Чёрная пятница", detail:"После открытия скидок покупатели приходят группами по три.", group:3, heavy:0, echo:3},
	push: {title:"Пуш о скидке", detail:"По уведомлению клиенты приходят группами по четыре.", group:4, heavy:0, echo:3},
	deploy: {title:"Первый релиз джунов", detail:"В новой версии клиента короткий тайм-аут: каждая вторая заявка может вызвать повтор.", group:2, heavy:0, echo:2},
	billing: {title:"Закрытие дня", detail:"Каждый четвёртый запрос пересчитывает остаток и требует больше работы.", group:3, heavy:4, echo:3},
	recovery: {title:"Восстановление связи", detail:"Клиенты возвращаются группами. У каждого короткий тайм-аут.", group:3, heavy:0, echo:1},
	audit: {title:"Сверка платежей", detail:"Каждый третий запрос запускает тяжёлую проверку.", group:3, heavy:3, echo:2},
};
const calendar = {
	1:["open","open"], 2:["sale","push"], 3:["billing","audit","billing"],
	4:["deploy","recovery","push"], 5:["billing","deploy","audit"], 6:["sale","push","audit","recovery"],
} as const;
export function waveEvent(level: Level, wave: number, seed: number) {
	const sequence = calendar[level];
	const event = sequence[(wave + (seed >>> 16)) % sequence.length];
	if (level === 1 && wave > 0 && (seed & 0x2000)) return events.deploy;
	return events[event]; }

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
	const event = waveEvent(level, wave, seed);
	const count = 6 + level * 2 + wave * 2;
	return Array.from({ length: count }, (_, i) => {
		const burst =
			event.group === 1 ? i * (wave ? 10 : 13) :
			Math.floor(i / event.group) * (level === 2 ? 24 : 18) + (i % event.group) * 3;
		return {
			tick: 1 + burst,
			id: wave * 100 + i + 1,
			work: event.heavy && i % event.heavy === 2 ? 8 : 3 + Number(random() > 0.58),
			speed: 13 + Math.floor(random() * 3),
			echo:
				i % event.echo === 0 || (level === 2 && i % 3 === 1)
					? 3 + Math.floor(random() * 2)
					: 0,
		};
	});
}
