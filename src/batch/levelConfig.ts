/**
 * Сценарии Batch Blast. Эти данные являются входным потоком, а не состоянием
 * движка. Их можно воспроизвести по level + seed и передать в любой renderer.
 */

export const batchLevels = [1, 2, 3, 4, 5, 6] as const;
export type BatchBlastLevel = typeof batchLevels[number];
export type BatchGroup = "blue" | "amber" | "pink";

export type OperationSpec = {
	id: string;
	group: BatchGroup;
	key: string;
	seq: number;
	arrivedTick: number;
	deadlineTick: number;
	payloadBytes: number;
	workUnits: number;
	source: "belt" | "cannon";
};

export type MedalThresholds = {
	bronze: number;
	silver: number;
	gold: number;
};

export type BatchBlastConfig = {
	level: BatchBlastLevel;
	title: string;

	chainCapacity: 14;
	ingressCapacity: 3;
	maxBatchSize: 6;
	headStepTicks: number;
	workerRate: number;
	overhead: number;
	arrivals: OperationSpec[];
	medalThresholds: MedalThresholds;
	workLimit?: number;
};

const GROUPS: readonly BatchGroup[] = ["blue", "amber", "pink"];

function seeded(seed: number) {
	let value = seed >>> 0;
	return () => {
		value = (value * 1664525 + 1013904223) >>> 0;
		return value / 0x1_0000_0000;
	};
}

function operation(
	level: BatchBlastLevel,
	index: number,
	arrivedTick: number,
	group: BatchGroup,
	deadlineSlack: number,
	source: OperationSpec["source"],
): OperationSpec {
	return {
		id: `L${level}-OP-${String(index + 1).padStart(3, "0")}`,
		group,
		key: `L${level}-request-${index + 1}`,
		seq: 1,
		arrivedTick,
		deadlineTick: arrivedTick + deadlineSlack,
		payloadBytes: 512,
		workUnits: 1,
		source,
	};
}

// The first shot can bridge a blue pair, then reconnect the separated amber group.
const opening: BatchGroup[] = [
	"blue",
	"amber",
	"blue",
	"blue",
	"amber",
	"amber",
];
const rounds = {
	1: {
		title: "Первый каскад",
		count: 32,
		colors: 2,
		interval: 24,
		head: 38,
		slack: 260,
		work: 105,
	},
	2: {
		title: "Горящие кольца",
		count: 43,
		colors: 3,
		interval: 20,
		head: 31,
		slack: 215,
		work: 152,
	},
	3: {
		title: "Полная лента",
		count: 52,
		colors: 3,
		interval: 16,
		head: 25,
		slack: 185,
		work: 185,
	},
	4: { title: "Срочные отправки", count: 60, colors: 3, interval: 15, head: 23, slack: 165, work: 206 },
	5: { title: "Короткое окно", count: 68, colors: 3, interval: 14, head: 22, slack: 150, work: 228 },
	6: { title: "Пиковая смена", count: 76, colors: 3, interval: 13, head: 20, slack: 135, work: 248 },
};
// Each stream reaches gold under the mixed scheduling policy (see batchBalance.test.ts).
export const balancedStreams = {
	1: [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 29, 30, 31, 32, 33, 34, 35],
	2: [5, 6, 7, 8, 10, 14, 18, 25, 32, 36, 39, 43, 46, 48, 52, 54, 58, 63, 64, 67, 68, 72, 78, 80, 84, 89, 93, 94, 96, 98, 99, 101],
	3: [1, 2, 3, 5, 13, 16, 17, 20, 21, 22, 23, 26, 40, 42, 43, 45, 47, 49, 54, 59, 60, 62, 65, 66, 68, 71, 82, 83, 84, 87, 93, 94],
	4: [2, 4, 7, 9, 13, 16, 17, 19, 23, 26, 32, 33, 38, 41, 43, 46, 47, 49, 52, 53, 54, 55, 56, 57, 62, 65, 66, 67, 80, 83, 85, 87],
	5: [7, 8, 12, 15, 17, 19, 21, 22, 23, 30, 34, 35, 36, 38, 39, 41, 42, 44, 51, 57, 61, 63, 64, 65, 67, 77, 79, 80, 83, 85, 86, 87],
	6: [2, 19, 21, 22, 23, 33, 38, 41, 58, 67, 68, 72, 79, 87, 111, 123, 141, 149, 168, 172, 184, 205, 212, 220, 222, 227, 235, 250, 256, 268, 279, 280],
} as const;
export function createBatchLevelConfig(
	level: BatchBlastLevel,
	seed = 1207,
): BatchBlastConfig {
	const round = rounds[level];
	const stream = balancedStreams[level][(seed >>> 0) % balancedStreams[level].length];
	const random = seeded(Math.imul(stream + level * 7919, 2654435761));
	const arrivals: OperationSpec[] = [];
	const add = (
		group: BatchGroup,
		tick: number,
		slack: number,
		source: OperationSpec["source"],
	) =>
		arrivals.push(
			operation(level, arrivals.length, tick, group, slack, source),
		);
	const start: BatchGroup[] =
		level === 1
			? opening
			: level === 2
				? ["pink", "blue", "amber", "pink", "pink", "blue"]
				: ["pink", "amber", "blue", "pink", "pink", "amber", "amber"];
	const palette = GROUPS.slice(0, round.colors);
	for (let i = palette.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[palette[i], palette[j]] = [palette[j], palette[i]];
	}
	const paint = (group: BatchGroup) => palette[GROUPS.indexOf(group)];
	const pair = level === 1 ? 2 : 3;
	const openingPair = start.slice(pair, pair + 2);
	const others = start.filter((_, i) => i < pair || i >= pair + 2);
	const gap = level === 1 ? 1 + Math.floor(random()*3) : Math.floor(random() * (others.length + 1));
	if (level === 1) {
		others.fill("amber");
		others[gap === 1 ? others.length - 1 : 0] = openingPair[0];
	}
	others.splice(gap, 0, ...openingPair);
	if (random() < 0.5) others.reverse();
	for (const group of others) add(paint(group), 0, round.slack, "belt");
	add(paint(openingPair[0]), 0, round.slack, "cannon");
	add(paint("amber"), 0, round.slack, "cannon");
	const urgentOffset = Math.floor(random() * 7);
	let tick = 15;
	let number = 0;
	while (arrivals.length < round.count) {
		const progress = arrivals.length / round.count;
		const color = GROUPS[Math.floor(random() * round.colors)];
		const source = number % 2 === 0 ? "belt" : "cannon";
		const urgent = level > 1 && (level <= 3 ? (number + urgentOffset) % 7 === 4 : (number + urgentOffset) % (9 - level) === 1);
		add(color, tick, urgent ? 85 - Math.max(0, level - 3) * 5 : round.slack, source);
		tick += Math.round(round.interval * (1 - 0.32 * progress));
		number++;
	}
	return {
		level,
		title: round.title,
		chainCapacity: 14,
		ingressCapacity: 3,
		maxBatchSize: 6,
		headStepTicks: round.head,
		workerRate: 5,
		overhead: 4,
		arrivals,
		medalThresholds: { bronze: 0.8, silver: 0.9, gold: 0.95 },
		workLimit: round.work,
	};
}
