import {
	advancedCampaign,
	initialMigration,
	isMigration,
	migrationChoices,
	migrationGoals,
	migrationLabels,
	migrationRows,
	migrationSchema,
	migrationSignals,
	runMigrationTurn,
	type Migration,
} from "./releaseCampaign";

export const releaseLevels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type Level = (typeof releaseLevels)[number];
export function isReleaseLevel(value: number): value is Level {
	return Number.isInteger(value) && value >= 1 && value <= releaseLevels.length;
}
export type Wire = Record<string, string | number>;
export type Field = {
	type: "string" | "number" | "string | number";
	required: boolean;
	values?: string[];
	fallback?: string;
};
export type Schema = Record<string, Field>;
export type Side = "request" | "response";
type Server = "A" | "B";
type Incident = {
	side: Side;
	kind: "forward" | "backward" | "data";
	field: string;
	reason: string;
	wire: Wire;
};
export type Exchange = {
	user: string;
	version: number;
	backend: Server;
	serverVersion: number;
	request: Wire;
	response?: Wire;
	row?: Wire;
	issue?: Incident;
};
export const campaign = {
	1: {
		title: "Почта при регистрации",
		goal: "Сохраняйте email каждой новой регистрации и сделайте поле обязательным.",
		limit: 8,
		parTurns: 5,
		timeLimitSeconds: null,
		path: "POST /registrations",
		intro:
			"У трёх пользователей ещё v1. Раскройте пакет, чтобы увидеть, что отправляет эта версия.",
	},
	2: {
		title: "Имя на пропуске",
		goal: "Разделите имя и фамилию, уберите fullName из запроса и требуйте язык пропуска. У терминала навсегда останется v1.",
		limit: 10,
		parTurns: 7,
		timeLimitSeconds: null,
		path: "POST /passes",
		intro:
			"Терминал передаёт имя одной строкой. Для всех пропусков без указанного языка согласован русский.",
	},
	3: {
		title: "Выдача посылок",
		goal: "Передавайте номер числом и новый статус pickup. Сохраните выдачу на старом терминале и проверьте откат под трафиком.",
		limit: 15,
		parTurns: 11,
		timeLimitSeconds: null,
		path: "POST /pickup",
		intro:
			"Узлы обновляются отдельно. v2 читает оба типа номера. v3 умеет выдавать pickup. Для старого терминала допустим общий статус ready.",
	},
	...advancedCampaign,
} as const;
export const labels: Record<string, string> = {
	...migrationLabels,
	"email-add": "Добавить email",
	"email-required": "Требовать email",
	"email-optional": "Сделать email необязательным",
	publish: "Выпустить клиент v2",
	wait: "Подождать такт",
	"names-add": "Добавить firstName и lastName",
	"names-drop": "Удалить fullName",
	"names-adapter": "Разобрать fullName адаптером",
	"names-default": "Подставлять «Гость» вместо имени",
	"locale-default": "Добавить язык с default ru",
	"locale-required": "Требовать язык",
	"parcel-type": "Разрешить число в parcelId",
	"enum-expand": "Добавить pickup в enum",
	"response-adapter": "Возвращать ready клиенту v1",
	"flag-on": "Включить выдачу pickup",
	"flag-off": "Выключить выдачу pickup",
	"bridge-A": "Backend A → v2",
	"bridge-B": "Backend B → v2",
	"final-A": "Backend A → v3",
	"final-B": "Backend B → v3",
	"rollback-A": "Откатить A",
	"rollback-B": "Откатить B",
};
const str = (required = true): Field => ({ type: "string", required });
export function initialSchemas(level: Level): Record<Side, Schema> {
	if (isMigration(level)) return migrationSchema(level);
	return {
		request:
			level === 3
				? { id: str(), parcelId: str() }
				: { id: str(), fullName: str() },
		response:
			level === 3
				? { id: str(), state: { ...str(), values: ["ready"] } }
				: { id: str() },
	};
}
export type State = {
	migration?: Migration;
	handoff?: { prepared: string[]; offset: number; cursor: number; committed: boolean; pending: boolean };
	level: Level;
	seed: number;
	turn: number;
	status: "playing" | "incident" | "budget" | "won";
	log: string[];
	schema: Record<Side, Schema>;
	previous: Record<Side, Schema>;
	users: { name: string; version: number; locked: boolean }[];
	published: boolean;
	backends: Record<Server, { version: number; history: number[] }>;
	namesAdapter: boolean;
	responseAdapter: boolean;
	flag: boolean;
	rollbackTested: boolean;
	rows: Wire[];
	accepted: number;
	exchanges: Exchange[];
	incident?: Incident;
};
function startingClients(level: Level, migration?: Migration): string[] {
	if (!migration) return ["Лена", "Илья", level === 1 ? "Аня" : "Терминал"];
	switch (level) {
		case 5:
			return ["Очередь"];
		case 7:
			return ["Касса 1", "Касса 2", "Касса 3"];
		case 9:
			return ["Издатель"];
		default:
			return [
				level === 10 ? "Очередь" : "Запись",
				...migration.accounts.map((account) => account.id),
				...(level === 4 ? ["Архив"] : []),
			];
	}
}
export function initial(level: Level, seed: number): State {
	const schema = initialSchemas(level);
	const migration = isMigration(level)
		? initialMigration(level, seed)
		: undefined;
	const userNames = startingClients(level, migration);
	return {
		migration,
		level,
		seed,
		turn: 0,
		status: "playing",
		log: [],
		schema,
		previous: structuredClone(schema),
		users: userNames.map((name, i) => ({
			name,
			version: 1,
			locked: (level === 2 || level === 3) && i === 2,
		})),
		published: false,
		backends: {
			A: { version: 1, history: [] },
			B: { version: 1, history: [] },
		},
		namesAdapter: false,
		responseAdapter: false,
		flag: false,
		rollbackTested: false,
		rows:
			migration && [4, 5, 6, 8, 10].includes(level)
				? migrationRows(migration)
				: [],
		accepted: 0,
		exchanges: [],
	};
}
// The previous shift has already completed part of the rollout. The archive
// cursor can refer to the last acknowledged record or to the next unread record.
const preparedActions: Record<Level, string[]> = {
	1:["email-add","publish"], 2:["names-add","names-adapter"], 3:["bridge-A","bridge-B"],
	4:["write-minor","map-archive-units"], 5:["decode-both","produce-v2"],
	6:["mirror-writes","sync-ledgers"], 7:["shadow-run","fix-scale"],
	8:["mirror-writes","snapshot"], 9:["roll-A","roll-B"], 10:["decode-both","mirror-writes"],
};
export function releaseScenario(level: Level, seed: number): State {
	const offset = 1 + ((seed >>> 5) % 2);
	const s = preparedActions[level].slice(0, offset).reduce(play, initial(level, seed));
	const prepared = s.log;
	s.log = [];
	s.handoff = { prepared, offset, committed: Boolean(seed & 1), cursor: 100 + seed % 8900, pending: true };
	return s;
}
export function releaseServers(s: State): readonly Server[] {
	return s.level === 3 || s.level === 7 || s.level === 9 ? ["A", "B"] : ["A"];
}
export function releaseSignals(s: State): { label: string; value: string }[] {
	const signals = s.migration ? migrationSignals(s, s.migration) : [];
	if (s.handoff?.pending) signals.unshift({ label: s.handoff.committed ? "Последняя подтверждённая запись" : "Первая неподтверждённая запись", value: String(s.handoff.cursor) });
	return signals;
}
export function choices(s: State): string[] {
	if (s.status !== "playing") return [];
	if (s.handoff?.pending) return [s.handoff.cursor, s.handoff.cursor + 1].map(n => "offset-" + n);
	if (s.migration) return migrationChoices(s, s.migration);
	const keys: string[] = [];
	const req = s.schema.request;
	if (s.level === 1) {
		if (!req.email) keys.push("email-add");
		keys.push(req.email?.required ? "email-optional" : "email-required");
	}
	if (s.level === 2) {
		if (!req.firstName) keys.push("names-add");
		if (req.fullName) keys.push("names-drop");
		if (!s.namesAdapter) keys.push("names-adapter");
		if (req.firstName && !req.firstName.fallback) keys.push("names-default");
		if (!req.locale?.fallback) keys.push("locale-default");
		if (!req.locale?.required) keys.push("locale-required");
	}
	if (s.level === 3) {
		for (const node of ["A", "B"] as const) {
			const b = s.backends[node];
			if (b.version === 1) keys.push("bridge-" + node);
			if (b.version < 3) keys.push("final-" + node);
			if (b.history.length) keys.push("rollback-" + node);
		}
		if (req.parcelId.type === "string") keys.push("parcel-type");
		if (!s.schema.response.state.values?.includes("pickup"))
			keys.push("enum-expand");
		if (!s.responseAdapter) keys.push("response-adapter");
		keys.push(s.flag ? "flag-off" : "flag-on");
	}
	if (!s.published) keys.push("publish");
	keys.push("wait");
	return keys;
}
function change(s: State, key: string) {
	const req = s.schema.request;
	switch (key) {
		case "publish":
			s.published = true;
			break;
		case "email-add":
			req.email = str(false);
			break;
		case "email-required":
			req.email = str();
			break;
		case "email-optional":
			req.email = str(false);
			break;
		case "names-add":
			req.firstName = str(false);
			req.lastName = str(false);
			break;
		case "names-drop":
			delete req.fullName;
			if (req.firstName) req.firstName.required = true;
			if (req.lastName) req.lastName.required = true;
			break;
		case "names-adapter":
			s.namesAdapter = true;
			break;
		case "names-default":
			req.firstName.fallback = "Гость";
			req.lastName.fallback = "Гость";
			break;
		case "locale-default":
			req.locale = { ...str(req.locale?.required ?? false), fallback: "ru" };
			break;
		case "locale-required":
			req.locale = { ...str(), ...req.locale, required: true };
			break;
		case "parcel-type":
			req.parcelId.type = "string | number";
			break;
		case "enum-expand":
			s.schema.response.state.values = ["ready", "pickup"];
			break;
		case "response-adapter":
			s.responseAdapter = true;
			break;
		case "flag-on":
			s.flag = true;
			break;
		case "flag-off":
			s.flag = false;
			break;
		default: {
			const [op, node] = key.split("-");
			if (node !== "A" && node !== "B") break;
			const b = s.backends[node];
			if (op === "rollback") {
				const old = b.version;
				b.version = b.history.pop() ?? 1;
				if (
					old === 3 &&
					s.flag &&
					s.published &&
					s.schema.request.parcelId.type !== "string" &&
					s.schema.response.state.values?.includes("pickup") &&
					s.users.every((u) => u.locked || u.version === 2)
				)
					s.rollbackTested = true;
			} else {
				b.history.push(b.version);
				b.version = op === "bridge" ? 2 : 3;
			}
		}
	}
}
function decode(
	wire: Wire,
	schema: Schema,
	strict = false,
): { value: Wire; field?: string; reason?: string } {
	const value: Wire = {};
	for (const [key, f] of Object.entries(schema)) {
		const v = wire[key] ?? f.fallback;
		if (v === undefined) {
			if (f.required)
				return {
					value,
					field: key,
					reason: "Отсутствует обязательное поле " + key + ".",
				};
			continue;
		}
		if (
			(f.type !== "string | number" && typeof v !== f.type) ||
			(f.values && !f.values.includes(String(v)))
		)
			return {
				value,
				field: key,
				reason:
					key +
					" получило " +
					JSON.stringify(v) +
					". Получатель ожидает " +
					(f.values?.join(" | ") ?? f.type) +
					".",
			};
		value[key] = v;
	}
	if (strict) {
		const extra = Object.keys(wire).find((k) => !(k in schema));
		if (extra)
			return {
				value,
				field: extra,
				reason: "Получатель отклоняет неизвестное поле " + extra + ".",
			};
	}
	return { value };
}
function exchange(s: State, i: number, node: Server, queued = false): Exchange {
	const u = s.users[i],
		version = queued ? 1 : u.version,
		server = s.backends[node].version;
	const id = queued
		? "archive-" + s.seed + "-" + s.turn
		: [s.seed, s.turn, i, node].join("-");
	const index = ((s.seed % 3) + i + s.turn) % 3;
	const first = ["Мария", "Марк", "Анна"][index],
		last = ["Соколова", "Морозов", "Волкова"][index];
	const fullName = first + " " + last,
		email = "user-" + id + "@example.org",
		parcel = 1000 + (s.seed % 811) + s.turn * 10 + i;
	const request: Wire = { id };
	if (s.level === 3) request.parcelId = version === 1 ? String(parcel) : parcel;
	else if (s.level === 2 && version === 2) {
		Object.assign(request, {
			firstName: first,
			lastName: last,
			locale: "ru",
			fullName,
		});
	} else {
		request.fullName = fullName;
		if (s.level === 1 && version === 2) request.email = email;
	}
	const x: Exchange = {
		user: queued ? "Очередь терминала" : u.name,
		version,
		backend: node,
		serverVersion: server,
		request,
	};
	const fail = (
		side: Side,
		kind: Incident["kind"],
		field: string,
		reason: string,
		wire: Wire,
	) => {
		x.issue = { side, kind, field, reason, wire };
		return x;
	};
	let wire = { ...request };
	if (
		s.level === 2 &&
		s.namesAdapter &&
		version === 1 &&
		typeof wire.fullName === "string"
	) {
		const [f, l] = wire.fullName.split(" ");
		wire = { ...wire, firstName: f, lastName: l };
	}
	const schema =
		s.level === 3 && server === 1
			? { ...s.schema.request, parcelId: str() }
			: s.schema.request;
	const read = decode(wire, schema, s.level === 1);
	if (read.field)
		return fail(
			"request",
			version === 1 ? "backward" : "forward",
			read.field,
			read.reason!,
			request,
		);
	const row = read.value;
	if (
		s.level === 2 &&
		row.firstName !== undefined &&
		row.firstName + " " + row.lastName !== fullName
	)
		return fail(
			"request",
			"data",
			"firstName",
			"На пропуске получилось «" +
				row.firstName +
				" " +
				row.lastName +
				"». Пользователь ввёл «" +
				fullName +
				"».",
			request,
		);
	if (
		s.level === 2 &&
		row.fullName !== fullName &&
		row.firstName + " " + row.lastName !== fullName
	)
		return fail(
			"request",
			"data",
			"fullName",
			"После чтения запроса исходное имя нельзя восстановить.",
			request,
		);
	if (s.level === 3 && Number(row.parcelId) !== parcel)
		return fail(
			"request",
			"data",
			"parcelId",
			"Номер посылки изменился при чтении.",
			request,
		);
	x.row = row;
	const response: Wire = { id };
	if (s.level === 3)
		response.state = server === 3 && s.flag ? "pickup" : "ready";
	if (s.level === 3) {
		const encoded = decode(response, s.schema.response);
		if (encoded.field) {
			x.response = response;
			return fail(
				"response",
				"forward",
				encoded.field,
				encoded.reason!,
				response,
			);
		}
		if (version === 1 && s.responseAdapter && response.state === "pickup")
			response.state = "ready";
	}
	x.response = response;
	const clientSchema =
		s.level === 3 && version === 1
			? initialSchemas(3).response
			: s.schema.response;
	const received = decode(response, clientSchema);
	if (received.field)
		return fail(
			"response",
			version === 1 ? "forward" : "backward",
			received.field,
			received.reason!,
			response,
		);
	return x;
}
export function goals(s: State): [string, boolean][] {
	if (s.migration) return migrationGoals(s, s.migration);
	const req = s.schema.request;
	switch (s.level) {
		case 1:
			return [
				["email обязателен", !!req.email?.required],
				[
					"Все регистрации сохраняют присланный email",
					s.exchanges.length > 0 &&
						s.exchanges.every(
							(x) =>
								typeof x.request.email === "string" &&
								x.row?.email === x.request.email,
						),
				],
			];
		case 2:
			return [
				[
					"Хранилище принимает имя и фамилию отдельно",
					!req.fullName &&
						!!req.firstName?.required &&
						!!req.lastName?.required,
				],
				[
					"Терминал и приложение печатают исходное имя",
					s.published &&
						s.users.every((u) => u.locked || u.version === 2) &&
						s.exchanges.length > 0 &&
						s.exchanges.every(
							(x) => x.row?.firstName && x.row?.lastName && !x.issue,
						),
				],
				[
					"Для каждого пропуска указан язык",
					!!req.locale?.required &&
						s.exchanges.every((x) => x.row?.locale === "ru"),
				],
			];
		case 3:
			return [
				[
					"Приложения отправляют номер числом",
					s.users.every((u) => u.locked || u.version === 2) &&
						req.parcelId.type === "string | number",
				],
				[
					"Оба узла выдают pickup, терминал читает ready",
					s.flag &&
						s.exchanges.some((x) => x.version === 2) &&
						s.exchanges.every(
							(x) =>
								x.response?.state === (x.version === 1 ? "ready" : "pickup"),
						),
				],
				[
					"Проверен откат работающего узла под новым трафиком",
					s.rollbackTested,
				],
			];
		default:
			throw new Error("Отсутствует состояние миграции уровня " + s.level);
	}
}
export function play(current: State, key: string): State {
	if (!choices(current).includes(key)) return current;
	const s = structuredClone(current);
	s.log.push(key);
	if (s.handoff?.pending) {
		const { cursor, committed } = s.handoff;
		const expected = cursor + Number(committed);
		const actual = Number(key.slice(7));
		s.handoff.pending = false;
		if (expected !== actual) {
			s.status = "incident";
			const wire = { cursor, actual, expected };
			s.incident = {kind:"data", side:"request", field:"offset", wire, reason: actual < expected ? "Уже подтверждённая запись отправлена повторно." : "Пропущена неподтверждённая запись."};
			s.exchanges = [{user:"Архив", version:1, backend:"A", serverVersion:1, request:wire, issue:s.incident}];
		}
		return s;
	}
	s.turn++;
	if (s.migration) runMigrationTurn(s, s.migration, key);
	else runContractTurn(s, current.schema, key);
	s.accepted += s.exchanges.filter((x) => !x.issue).length;
	s.incident = s.exchanges.find((x) => x.issue)?.issue;
	if (s.incident) s.status = "incident";
	else if (goals(s).every(([, ok]) => ok)) s.status = "won";
	else if (s.turn >= campaign[s.level].limit) s.status = "budget";
	return s;
}
function runContractTurn(
	s: State,
	previousSchema: Record<Side, Schema>,
	key: string,
) {
	change(s, key);
	if (JSON.stringify(s.schema) !== JSON.stringify(previousSchema)) {
		s.previous = previousSchema;
		if (s.level < 3) s.backends.A.version++;
	}
	if (s.published) {
		const next = s.users.find((u) => !u.locked && u.version === 1);
		if (next) next.version = 2;
	}
	s.exchanges = [];
	for (let i = 0; i < s.users.length; i++)
		for (const node of (s.level === 3 ? ["A", "B"] : ["A"]) as Server[])
			s.exchanges.push(exchange(s, i, node));
	if (s.level === 3 && s.turn <= 4)
		s.exchanges.push(exchange(s, 2, s.turn % 2 ? "A" : "B", true));
	for (const x of s.exchanges) {
		if (x.row) s.rows.push(x.row);
	}
}
export function replay(level: Level, seed: number, actions: string[], handoff = false): State {
	return actions.reduce(play, handoff ? releaseScenario(level, seed) : initial(level, seed));
}
