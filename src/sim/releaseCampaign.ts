import type {
	Exchange,
	Field,
	Level,
	Schema,
	Side,
	State,
	Wire,
} from "./releaseManager";

export const advancedCampaign = {
	4: {
		title: "Цены из архива",
		path: "GET /catalog/prices",
		goal: "Переведи цены из рублей в копейки. Каждая архивная карточка должна открываться с прежней стоимостью.",
		intro:
			"В каталоге и архиве цены записаны по-разному. При импорте по умолчанию сумма считается рублями. Проверь единицы архивных строк до переноса.",
		limit: 8,
		parTurns: 4,
		timeLimitSeconds: 180,
	},
	5: {
		title: "Сообщения в пути",
		path: "POST /billing/inbox",
		goal: "Обнови издателя и откажись от декодера v1, сохранив каждое сообщение.",
		intro:
			"В очереди восемь старых пакетов. За ход приходит ещё один, а обработчик разбирает до трёх, начиная с самого старого.",
		limit: 8,
		parTurns: 4,
		timeLimitSeconds: 150,
	},
	6: {
		title: "Переезд бухгалтерии",
		path: "GET /ledger/balance",
		goal: "Переключи чтение на новый регистр и отключи старую запись. Балансы должны совпасть до копейки.",
		intro:
			"Платёж меняет один счёт за ход. Зеркальная запись переносит только новые изменения, начальные балансы нужно скопировать.",
		limit: 8,
		parTurns: 4,
		timeLimitSeconds: 120,
	},
	7: {
		title: "Канарейка на кассе",
		path: "GET /checkout/quote",
		goal: "Проверь новую кассу в тени, затем на одном покупателе и переведи на неё весь трафик.",
		intro:
			"Старая касса принимает рубли и возвращает копейки. Теневой расчёт покажет ошибки единиц ещё до ответа покупателю.",
		limit: 7,
		parTurns: 4,
		timeLimitSeconds: 95,
	},
	8: {
		title: "Снимок под записью",
		path: "PATCH /wallet/balance",
		goal: "Перенеси снимок в новый регистр без потери правок, которые поступают во время копирования.",
		intro:
			"Снимок фиксирует ревизию каждого счёта. За каждым ходом приходит новая запись. При несовпадении ревизий можно перечитать счёт.",
		limit: 7,
		parTurns: 4,
		timeLimitSeconds: 75,
	},
	9: {
		title: "Откат под нагрузкой",
		path: "POST /settlement",
		goal: "Обнови оба узла и издателя. Проверь на реальном платеже откат A к v1 и верни его на v2.",
		intro:
			"Платежи попадают на оба узла каждый ход. Старая сборка разбирает рубли. Внешний адаптер останется на месте при откате A.",
		limit: 9,
		parTurns: 6,
		timeLimitSeconds: 60,
	},
	10: {
		title: "Ночная смена расчётов",
		path: "POST /clearing/settle",
		goal: "Переведи платежи и балансы на копейки. Сверь регистры, переключи чтение и отключи старую запись.",
		intro:
			"В очереди девять платежей в рублях. Каждый ход приходит ещё один платёж, а обработчик проводит до двух. Пока переносишь снимок, балансы меняются.",
		limit: 12,
		parTurns: 9,
		timeLimitSeconds: 45,
	},
} as const;

export const migrationLabels = {
	"write-minor": "Записывать priceMinor",
	"map-archive-units": "Учитывать RUB и KOP в архиве",
	"copy-balances": "Пересчитать архив",
	"read-minor": "Читать копейки",
	"decode-both": "Принимать v1 и v2",
	"produce-v2": "Публиковать пакеты v2",
	"retire-v1": "Отключить декодер v1",
	"mirror-writes": "Писать в оба регистра",
	"sync-ledgers": "Скопировать балансы",
	"retire-ledger": "Остановить старую запись",
	"shadow-run": "Запустить теневую кассу",
	"fix-scale": "Переводить рубли в копейки",
	canary: "Направить одного покупателя на v2",
	promote: "Перевести весь трафик на v2",
	snapshot: "Снять снимок",
	"copy-cas": "Сверять ревизии при переносе",
	"copy-stale": "Записать снимок без проверки",
	"roll-A": "Обновить узел A",
	"roll-B": "Обновить узел B",
	"fallback-proxy": "Включить адаптер для v1",
	"rewind-A": "Откатить узел A",
	"audit-ledgers": "Сверить балансы",
};

type Action = keyof typeof migrationLabels;
const actions: Record<keyof typeof advancedCampaign, Action[]> = {
	4: ["write-minor", "map-archive-units", "copy-balances", "read-minor"],
	5: ["decode-both", "produce-v2", "retire-v1"],
	6: ["mirror-writes", "sync-ledgers", "read-minor", "retire-ledger"],
	7: ["shadow-run", "fix-scale", "canary", "promote"],
	8: ["mirror-writes", "snapshot", "copy-cas", "copy-stale", "read-minor"],
	9: ["roll-A", "roll-B", "produce-v2", "fallback-proxy", "rewind-A"],
	10: [
		"decode-both",
		"produce-v2",
		"mirror-writes",
		"snapshot",
		"copy-cas",
		"copy-stale",
		"audit-ledgers",
		"read-minor",
		"retire-v1",
		"retire-ledger",
	],
};

type Account = {
	id: string;
	expectedMinor: number;
	rub: number;
	minor?: number;
	revision: number;
};
type Message = { account: number; wire: Wire };
type ArchivePrice = {
	id: string;
	unit: "RUB" | "KOP";
	amount: number;
	minor?: number;
};
function archiveInMinor(row: ArchivePrice) {
	return row.unit === "RUB" ? row.amount * 100 : row.amount;
}
export type Migration = {
	archive: ArchivePrice[];
	perEntryUnit: boolean;
	accounts: Account[];
	queue: Message[];
	snapshot: Account[];
	compareRevisions: boolean;
	skippedStale: number;
	dualWrite: boolean;
	oldWrite: boolean;
	newRead: boolean;
	readV1: boolean;
	readV2: boolean;
	produceV2: boolean;
	shadow: boolean;
	fixedScale: boolean;
	shadowErrors: number;
	traffic: number;
	canaryVerified: boolean;
	adapter: boolean;
	audited: boolean;
};

const textField: Field = { type: "string", required: true };
const moneyField: Field = { type: "number", required: true };
const schema = (key: string): Schema => ({
	id: { ...textField },
	[key]: { ...moneyField },
});
const bothFormats = (): Schema => ({
	id: { ...textField },
	rub: { ...moneyField, required: false },
	minor: { ...moneyField, required: false },
});
export function migrationSchema(level: Level): Record<Side, Schema> {
	const response =
		level === 7
			? "minor"
			: level === 5 || level === 9
				? "acceptedMinor"
				: "rub";
	return { request: schema("rub"), response: schema(response) };
}
function message(seed: number, index: number, v2: boolean): Message {
	const account = ((seed >>> 0) + index) % 3;
	const rub = 10 + ((((seed >>> 0) % 113) + index * 7) % 113);
	const id = ["pay", seed, index].join("-");
	return { account, wire: v2 ? { id, minor: rub * 100 } : { id, rub } };
}
export function initialMigration(level: Level, seed: number): Migration {
	const count = level === 5 ? 8 : level === 10 ? 9 : 0;
	return {
		archive:
			level === 4
				? [
						{
							id: "catalog-old-1",
							unit: "RUB",
							amount: 80 + ((seed >>> 0) % 39),
						},
						{
							id: "catalog-old-2",
							unit: "KOP",
							amount: 7990 + ((seed >>> 0) % 79),
						},
					]
				: [],
		perEntryUnit: false,
		accounts: Array.from({ length: 3 }, (_, index) => {
			const rub = 75 + ((seed >>> 0) % 53) + index * 13;
			return {
				id: "acc-" + (index + 1),
				rub,
				expectedMinor: rub * 100,
				revision: 1,
			};
		}),
		queue: Array.from({ length: count }, (_, index) =>
			message(seed, index, false),
		),
		snapshot: [],
		compareRevisions: false,
		skippedStale: 0,
		dualWrite: false,
		oldWrite: true,
		newRead: false,
		readV1: true,
		readV2: false,
		produceV2: false,
		shadow: false,
		fixedScale: false,
		shadowErrors: 0,
		traffic: 0,
		canaryVerified: false,
		adapter: false,
		audited: false,
	};
}
export const isMigration = (
	level: Level,
): level is keyof typeof advancedCampaign => level >= 4;
export function migrationChoices(s: State, m: Migration) {
	if (!isMigration(s.level)) return [];
	return [
		...actions[s.level].filter((action) => {
			switch (action) {
				case "roll-A":
					return s.backends.A.version === 1;
				case "roll-B":
					return s.backends.B.version === 1;
				case "rewind-A":
					return s.backends.A.version === 2 && !s.rollbackTested;
				case "copy-stale":
				case "copy-cas":
					return m.snapshot.length > 0 && !m.compareRevisions;
				case "copy-balances":
				case "sync-ledgers":
					return m.dualWrite && ![...(s.handoff?.prepared ?? []), ...s.log].includes(action);
				case "canary":
					return m.shadow && m.traffic === 0;
				case "audit-ledgers":
					return !m.audited;
				default:
					return ![...(s.handoff?.prepared ?? []), ...s.log].includes(action);
			}
		}),
		"wait",
	];
}
// Archive/snapshot copies represent the complete bounded data set, not just the packet on screen.
function applyOperation(s: State, m: Migration, operation: string) {
	switch (operation) {
		case "write-minor":
		case "mirror-writes":
			m.dualWrite = true;
			break;
		case "map-archive-units":
			m.perEntryUnit = true;
			break;
		case "copy-balances":
			for (const row of m.archive)
				row.minor = m.perEntryUnit ? archiveInMinor(row) : row.amount * 100;
			for (const a of m.accounts) a.minor = a.rub * 100;
			break;
		case "sync-ledgers":
			for (const a of m.accounts) a.minor = a.rub * 100;
			break;
		case "read-minor":
			m.newRead = true;
			s.schema.response = schema("minor");
			break;
		case "decode-both":
			m.readV2 = true;
			s.schema.request = bothFormats();
			break;
		case "produce-v2":
			m.produceV2 = true;
			break;
		case "retire-v1":
			m.readV1 = false;
			s.schema.request = schema("minor");
			break;
		case "retire-ledger":
			m.oldWrite = false;
			break;
		case "shadow-run":
			m.shadow = true;
			s.backends.B.version = 2;
			break;
		case "fix-scale":
			m.fixedScale = true;
			break;
		case "canary":
			m.traffic = 1;
			break;
		case "promote":
			m.traffic = 3;
			s.backends.B.version = 2;
			break;
		case "snapshot":
			m.snapshot = structuredClone(m.accounts);
			break;
		case "copy-stale":
		case "copy-cas":
			m.compareRevisions = operation === "copy-cas";
			for (const [i, archived] of m.snapshot.entries()) {
				const current = m.accounts[i];
				const reread =
					m.compareRevisions && current.revision !== archived.revision;
				if (reread) m.skippedStale++;
				current.minor = (reread ? current.rub : archived.rub) * 100;
			}
			break;
		case "roll-A":
			s.backends.A.version = 2;
			break;
		case "roll-B":
			s.backends.B.version = 2;
			break;
		case "rewind-A":
			s.backends.A.version = 1;
			break;
		case "fallback-proxy":
			m.adapter = true;
			break;
	}
}

function packet(
	user: string,
	request: Wire,
	backend: "A" | "B" = "A",
	serverVersion = 1,
): Exchange {
	return {
		user,
		backend,
		version: "minor" in request ? 2 : 1,
		serverVersion,
		request,
	};
}
function failure(
	x: Exchange,
	field: string,
	reason: string,
	wire: Wire,
	side: Side = "request",
) {
	x.issue = {
		kind:
			side === "response" ? "data" : x.version === 2 ? "forward" : "backward",
		side,
		field,
		reason,
		wire: { ...wire },
	};
}
function wireRow(account: Account): Wire {
	const row: Wire = {
		id: account.id,
		rub: account.rub,
		revision: account.revision,
	};
	if (account.minor !== undefined) row.minor = account.minor;
	return row;
}
export function migrationRows(m: Migration): Wire[] {
	return [
		...m.accounts.map(wireRow),
		...m.archive.map((archive) => ({ ...archive })),
	];
}
function applyWrite(m: Migration, account: Account, minor: number) {
	account.expectedMinor = minor;
	account.revision++;
	if (m.oldWrite) account.rub = minor / 100;
	if (m.dualWrite) account.minor = minor;
}
function readBalance(
	m: Migration,
	account: Account,
	x: Exchange,
	compare: boolean,
) {
	const row = wireRow(account);
	x.row = row;
	const key = m.newRead ? "minor" : "rub";
	x.response = { id: account.id };
	if (key in row) x.response[key] = row[key];
	const shown = m.newRead ? account.minor : account.rub * 100;
	if (
		shown !== account.expectedMinor ||
		(compare &&
			(account.minor !== account.expectedMinor ||
				account.rub * 100 !== account.expectedMinor))
	) {
		failure(
			x,
			compare || m.newRead ? "minor" : "rub",
			"На счёте " +
				account.id +
				" ожидается " +
				account.expectedMinor +
				" коп. В регистре: " +
				(account.minor ?? "пусто") +
				" коп., в старом балансе " +
				account.rub +
				" ₽.",
			row,
			"response",
		);
	}
}
function ledgerTurn(s: State, m: Migration, operation: string) {
	const next = message(s.seed, s.turn, false);
	const current = m.accounts[next.account];
	applyWrite(m, current, Number(next.wire.rub) * 100);
	const write = packet("Запись", { id: current.id, rub: next.wire.rub });
	write.row = wireRow(current);
	write.response = { id: current.id, revision: current.revision };
	s.exchanges.push(write);
	for (const account of m.accounts) {
		const x = packet(account.id, { id: account.id });
		readBalance(
			m,
			account,
			x,
			operation === "copy-stale" || operation === "copy-cas",
		);
		s.exchanges.push(x);
	}
	for (const archived of m.archive) {
		const x = packet("Архив", {
			id: archived.id,
			amount: archived.amount,
			unit: archived.unit,
		});
		const expected = archiveInMinor(archived);
		const shown = m.newRead ? archived.minor : expected;
		x.response = { id: archived.id };
		if (shown !== undefined)
			x.response[m.newRead ? "minor" : "rub"] = m.newRead ? shown : shown / 100;
		x.row = { ...x.request };
		if (archived.minor !== undefined) x.row.minor = archived.minor;
		if (
			shown !== expected ||
			(operation === "copy-balances" && archived.minor !== expected)
		)
			failure(
				x,
				"minor",
				"В архиве " +
					archived.amount +
					" " +
					archived.unit +
					" — это " +
					expected +
					" коп. В новом поле " +
					(archived.minor ?? "пусто") +
					".",
				x.row,
				"response",
			);
		s.exchanges.push(x);
	}
}
function queueTurn(s: State, m: Migration, operation: string) {
	const next = message(s.seed, s.turn + 20, m.produceV2);
	m.queue.push(next);
	const quota = Math.min(m.queue.length, s.level === 5 ? 3 : 2);
	for (let i = 0; i < quota; i++) {
		const item = m.queue[0];
		const x = packet("Очередь", item.wire);
		s.exchanges.push(x);
		const v2 = "minor" in item.wire;
		if (v2 ? !m.readV2 : !m.readV1) {
			const field = v2 ? "minor" : "rub";
			failure(
				x,
				field,
				"Декодер снят или ещё не установлен. Очередное сообщение содержит " +
					field +
					".",
				item.wire,
			);
			break;
		}
		const minor = v2 ? Number(item.wire.minor) : Number(item.wire.rub) * 100;
		m.queue.shift();
		const account = m.accounts[item.account];
		applyWrite(m, account, account.expectedMinor + minor);
		x.row = wireRow(account);
		x.response = { id: item.wire.id, acceptedMinor: minor };
	}
	if (s.exchanges.some((x) => x.issue)) return;
	if (s.level === 10) {
		for (const a of m.accounts) {
			const x = packet(a.id, { id: a.id });
			readBalance(
				m,
				a,
				x,
				["audit-ledgers", "copy-stale", "copy-cas"].includes(operation),
			);
			s.exchanges.push(x);
		}
		if (operation === "audit-ledgers" && s.exchanges.every((x) => !x.issue))
			m.audited = true;
	}
}
function checkoutTurn(s: State, m: Migration) {
	m.shadowErrors = 0;
	for (let i = 0; i < 3; i++) {
		const item = message(s.seed, s.turn * 3 + i, false);
		const expected = Number(item.wire.rub) * 100;
		const offered = m.fixedScale ? expected : Number(item.wire.rub);
		const liveV2 = i < m.traffic;
		const name = "Касса " + (i + 1);
		const x = packet(name, item.wire, liveV2 ? "B" : "A", liveV2 ? 2 : 1);
		x.response = { id: item.wire.id, minor: liveV2 ? offered : expected };
		if (m.shadow) {
			x.row = { id: item.wire.id, actualMinor: expected, shadowMinor: offered };
			if (offered !== expected) m.shadowErrors++;
		}
		if (x.response.minor !== expected)
			failure(
				x,
				"minor",
				"Покупатель получил цену " +
					offered +
					" коп. вместо " +
					expected +
					" коп.",
				x.response,
				"response",
			);
		s.exchanges.push(x);
	}
	if (m.traffic === 1 && s.exchanges.every((x) => !x.issue))
		m.canaryVerified = true;
}
function settlementTurn(s: State, m: Migration, operation: string) {
	for (const [i, node] of (["A", "B"] as const).entries()) {
		const item = message(s.seed, s.turn * 2 + i, m.produceV2);
		const server = s.backends[node].version;
		const x = packet("Издатель", item.wire, node, server);
		s.exchanges.push(x);
		if (server === 1 && m.produceV2 && !m.adapter) {
			failure(
				x,
				"rub",
				"Узел " + node + " на v1 ожидает rub, а издатель прислал minor.",
				x.request,
			);
			continue;
		}
		const minor = m.produceV2
			? Number(item.wire.minor)
			: Number(item.wire.rub) * 100;
		const forwarded =
			server === 1 && m.produceV2
				? { id: item.wire.id, rub: minor / 100 }
				: item.wire;
		const acceptedMinor =
			"rub" in forwarded
				? Number(forwarded.rub) * 100
				: Number(forwarded.minor);
		x.row = { ...forwarded };
		x.response = { id: item.wire.id, acceptedMinor };
		if (
			operation === "rewind-A" &&
			node === "A" &&
			m.produceV2 &&
			acceptedMinor === minor
		)
			s.rollbackTested = true;
	}
}
export function runMigrationTurn(s: State, m: Migration, operation: string) {
	const before = structuredClone(s.schema);
	applyOperation(s, m, operation);
	if (s.level === 9)
		s.schema.request =
			m.adapter || (s.backends.A.version === 2 && s.backends.B.version === 2)
				? bothFormats()
				: schema("rub");
	if (JSON.stringify(before) !== JSON.stringify(s.schema)) s.previous = before;
	s.exchanges = [];
	if (s.level === 5 || s.level === 10) queueTurn(s, m, operation);
	else if (s.level === 7) checkoutTurn(s, m);
	else if (s.level === 9) settlementTurn(s, m, operation);
	else ledgerTurn(s, m, operation);
	s.rows =
		s.level === 7 || s.level === 9
			? [...s.rows, ...s.exchanges.flatMap((x) => (x.row ? [x.row] : []))]
			: migrationRows(m);
	s.users = [
		...new Map(
			s.exchanges.map((x) => [
				x.user,
				{ name: x.user, version: x.version, locked: false },
			]),
		).values(),
	];
}

type Goal = [string, boolean];
export function migrationGoals(s: State, m: Migration): Goal[] {
	const parity = m.accounts.every((a) => a.minor === a.expectedMinor);
	switch (s.level) {
		case 4:
			return [
				[
					"Архив пересчитан в копейки",
					[...(s.handoff?.prepared ?? []), ...s.log].includes("copy-balances") &&
						parity &&
						m.archive.every((row) => row.minor === archiveInMinor(row)),
				],
				["Каталог читает копейки и пишет новые цены", m.newRead && m.dualWrite],
			];
		case 5:
			return [
				["Издатель публикует v2", m.produceV2],
				[
					"Новый формат обработан, декодер v1 снят",
					m.readV2 &&
						!m.readV1 &&
						m.queue.every((p) => "minor" in p.wire) &&
						s.exchanges.some((x) => x.version === 2 && x.response),
				],
			];
		case 6:
			return [
				[
					"Все балансы скопированы и совпадают",
					[...(s.handoff?.prepared ?? []), ...s.log].includes("sync-ledgers") && parity,
				],
				[
					"Новая запись и чтение работают отдельно от старого регистра",
					m.dualWrite && m.newRead && !m.oldWrite,
				],
			];
		case 7:
			return [
				["Тень сверена без расхождений", m.shadow && m.shadowErrors === 0],
				["Канарейка дала верную цену", m.canaryVerified],
				["Все три кассы обслуживает v2", m.traffic === 3],
			];
		case 8:
			return [
				[
					"Снимок перенесён с проверкой ревизий",
					m.compareRevisions && m.skippedStale > 0,
				],
				[
					"Новый регистр отдаёт актуальные балансы",
					m.dualWrite && parity && m.newRead,
				],
			];
		case 9:
			return [
				[
					"Оба узла принимают платежи v2",
					m.produceV2 &&
						s.backends.A.version === 2 &&
						s.backends.B.version === 2,
				],
				["Платёж прошёл через откат A", s.rollbackTested],
			];
		case 10:
			return [
				[
					"Очередь перешла на v2, старый декодер снят",
					m.produceV2 &&
						m.readV2 &&
						!m.readV1 &&
						m.queue.every((p) => "minor" in p.wire),
				],
				[
					"Снимок перенесён с проверкой ревизий",
					m.compareRevisions && m.skippedStale > 0,
				],
				["Сверка пройдена, новые балансы актуальны", m.audited && parity],
				[
					"Чтение и запись переведены, старый регистр выведен",
					m.newRead && m.dualWrite && !m.oldWrite,
				],
			];
		default:
			return [];
	}
}
export function migrationSignals(s: State, m: Migration) {
	const signals: { label: string; value: string }[] = [];
	if (s.level === 5 || s.level === 10) {
		const old = m.queue.filter((p) => "rub" in p.wire).length;
		signals.push({
			label: "Остаток очереди",
			value: "v1: " + old + " · v2: " + (m.queue.length - old),
		});
		signals.push({
			label: "Декодер",
			value:
				[m.readV1 ? "v1" : "", m.readV2 ? "v2" : ""]
					.filter(Boolean)
					.join(" + ") || "отключён",
		});
	}
	if ([4, 6, 8, 10].includes(s.level)) {
		signals.push({
			label: s.level === 4 ? "Текущие цены в копейках" : "Балансы в копейках",
			value:
				m.accounts.filter((a) => a.minor === a.expectedMinor).length +
				" / " +
				m.accounts.length,
		});
		const writers = [
			m.oldWrite ? "рубли" : "",
			m.dualWrite ? "копейки" : "",
		].filter(Boolean);
		signals.push({
			label: "Чтение и запись",
			value:
				"Чтение: " +
				(m.newRead ? "копейки" : "рубли") +
				" · запись: " +
				(writers.join(" + ") || "остановлена"),
		});
	}
	if (s.level === 4)
		signals.push(
			{
				label: "Архивные цены",
				value: m.archive.map((row) => row.amount + " " + row.unit).join(" · "),
			},
			{
				label: "Правило импорта",
				value: m.perEntryUnit
					? "По единице каждой строки"
					: "Все значения в рублях",
			},
		);
	if (s.level === 8 || s.level === 10)
		signals.push({
			label: "Снимок",
			value: m.snapshot.length
				? "Строк: " + m.snapshot.length + " · перечитано: " + m.skippedStale
				: "Ещё не снят",
		});
	if (s.level === 7) {
		signals.push({ label: "Покупатели на v2", value: m.traffic + " / 3" });
		signals.push({
			label: "Расхождения в тени",
			value: m.shadow ? m.shadowErrors + " / 3" : "Тень выключена",
		});
	}
	if (s.level === 9) {
		signals.push({
			label: "Формат издателя",
			value: m.produceV2 ? "v2 · копейки" : "v1 · рубли",
		});
		signals.push({
			label: "Проверка отката",
			value: s.rollbackTested ? "Платёж принят" : "Ожидает проверки",
		});
	}
	return signals;
}
