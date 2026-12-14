export const roundLevels = [1, 2, 3, 4, 5, 6] as const;
export type Level = (typeof roundLevels)[number];
export function decisionTime(level: Level, index: number) {
	return Math.max(1500, 5000 - (level - 1) * 400 - index * 200);
}
export type Decision = "credit" | "skip" | "timeout";
export const roundNames = [
	"Первые платежи",
	"Перемешанная очередь",
	"Долгая память",
	"Волна повторов",
	"Поздние доставки",
	"Пиковая нагрузка",
];
export type Payment = { id: string; amount: number };
export type Delivery = Payment & { number: number };
export type DecisionRecord = Delivery & {
	action: Decision;
	alreadyPaid: boolean;
	correct: boolean;
	balance: number;
};
export type ExactlyOnceState = {
	seed: number;
	level: Level;
	events: Delivery[];
	decisions: DecisionRecord[];
	feedback: boolean;
	finished: boolean;
};

export function initExactlyOnce(seed: number, level: Level): ExactlyOnceState {
	let random = (seed ^ Math.imul(level, 0x9e3779b9)) >>> 0;
	const draw = (limit: number) => {
		random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
		return Math.floor((random / 2 ** 32) * limit);
	};
	const count = [4, 7, 12, 14, 16, 18][level - 1];
	const schedule = [0];
	const remaining: number[] = Array.from({length: count}, (_, id) => id === 0 ? 1 : 2);

	for (let i = 0; i < Math.max(0, level - 3) + (level > 3 ? 3 : 0); i++) remaining[draw(count)]++;
	const lateRepeat = level > 1 ? draw(Math.min(count, 3)) : null;
	if (lateRepeat !== null) remaining[lateRepeat]--;
	let introduced = 1;
	while (remaining.some(n => n > 0)) {
		const repeats = remaining.flatMap((n, id) => n && id < introduced ? [id] : []);
		const next = introduced < count && (!repeats.length || draw(100) < 58)
			? introduced++ : repeats.length ? repeats[draw(repeats.length)] : remaining.findIndex(n => n > 0);
		schedule.push(next);
		remaining[next]--;
	}
	if (lateRepeat !== null) schedule.push(lateRepeat);
	const numbers = Array.from({ length: 90 }, (_, i) => 10 + i);
	const payments = Array.from(
		{ length: Math.max(...schedule) + 1 },
		(_, i) => ({
			id: "P-" + numbers.splice(draw(numbers.length), 1)[0],
			amount: i < 2 ? 100 : [50, 100, 150, 200][draw(4)],
		}),
	);
	return {
		seed: seed >>> 0,
		level,
		events: schedule.map((payment, i) => ({
			...payments[payment],
			number: i + 1,
		})),
		decisions: [],
		feedback: false,
		finished: false,
	};
}

export function decide(
	state: ExactlyOnceState,
	action: Decision,
): ExactlyOnceState {
	if (state.feedback || state.finished) return state;
	const delivery = state.events[state.decisions.length];
	const alreadyPaid = state.decisions.some(
		(d) => d.id === delivery.id && d.action === "credit",
	);
	const balance =
		(state.decisions.at(-1)?.balance ?? 0) +
		(action === "credit" ? delivery.amount : 0);
	const decision = {
		...delivery,
		action,
		alreadyPaid,
		correct: action !== "timeout" && (action === "skip") === alreadyPaid,
		balance,
	};
	return {
		...state,
		decisions: [...state.decisions, decision],
		feedback: true,
	};
}

export function nextDelivery(state: ExactlyOnceState): ExactlyOnceState {
	if (!state.feedback || state.finished) return state;
	return {
		...state,
		feedback: false,
		finished: state.decisions.length === state.events.length,
	};
}

export function getResult(state: ExactlyOnceState) {
	const expected = new Map(state.events.map((e) => [e.id, e.amount]));
	const paid = new Set(
		state.decisions.filter((d) => d.action === "credit").map((d) => d.id),
	);
	const missing = [...expected].filter(([id]) => !paid.has(id));
	const extra = state.decisions.filter(
		(d) => d.action === "credit" && d.alreadyPaid,
	);
	const correct = state.decisions.filter((d) => d.correct).length;
	const balance = state.decisions.at(-1)?.balance ?? 0;
	return {
		correct,
		balance,
		unique: expected.size,
		paid: paid.size,
		missing: missing.reduce((n, [, amount]) => n + amount, 0),
		extra: extra.reduce((n, d) => n + d.amount, 0),
		success: state.finished && !missing.length && !extra.length,
		score: Math.round((1000 * correct) / state.events.length),
	};
}

export function explain(d: DecisionRecord): string {
	if (d.action === "timeout") return `Время истекло. По этой доставке ${d.id} начислено 0 ₽.`;
	if (d.action === "credit")
		return d.alreadyPaid
			? `Платёж ${d.id} уже был зачислен. Ещё ${d.amount} ₽ ушли на счёт повторно.`
			: `До этого начислений по ${d.id} не было. На счёт поступило ${d.amount} ₽.`;
	return d.alreadyPaid
		? `Платёж ${d.id} уже зачислен. Эта доставка добавила 0 ₽.`
		: `По ${d.id} ещё не было начисления. Получатель пока не получил ${d.amount} ₽.`;
}
