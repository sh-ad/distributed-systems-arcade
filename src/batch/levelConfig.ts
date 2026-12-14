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
export function createBatchLevelConfig(
	level: BatchBlastLevel,
	seed = 1207,
): BatchBlastConfig {
	const round = rounds[level];
	const random = seeded(seed ^ (level * 7919));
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
	for (const group of start) add(group, 0, round.slack, "belt");
	add(level === 1 ? "blue" : "pink", 0, round.slack, "cannon");
	add("amber", 0, round.slack, "cannon");
	let tick = 15;
	let number = 0;
	while (arrivals.length < round.count) {
		const progress = arrivals.length / round.count;
		const color = GROUPS[Math.floor(random() * round.colors)];
		const source = number % 2 === 0 ? "belt" : "cannon";
		const urgent = level > 1 && (level <= 3 ? number % 7 === 4 : number % (9 - level) === 1);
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
