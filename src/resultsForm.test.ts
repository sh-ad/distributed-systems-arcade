import { afterEach, expect, test, vi } from "vitest";
import { selectPlayer } from "./player";
import { beginAttempt, checkCode, finishAttempt, savedReceipts } from "./score";

afterEach(() => { vi.unstubAllGlobals(); });

test("одна попытка даёт один запрос без ФИО, даже если сеть недоступна", async () => {
	const send = vi.fn().mockRejectedValue(new Error("offline"));
	vi.stubGlobal("fetch", send);
	const player = selectPlayer({ first: "Тест", last: "Пример", code: "TEST2" });
	beginAttempt("batch-blast", 1000);
	finishAttempt("batch-blast", 0, 8000, 2, 0);
	finishAttempt("batch-blast", 25, 9000, 3, 5);
	await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
	const [url, options] = send.mock.calls[0];
	expect(url).toMatch(/^https:\/\/docs\.google\.com\/forms\/d\/e\/[^/]+\/formResponse$/);
	expect(options).toMatchObject({ method: "POST", credentials: "omit", keepalive: true });
	expect(Object.fromEntries(options.body)).toEqual({
		"entry.188013976": "TEST2", "entry.56381811": "batch-blast",
		"entry.1077375706": "2", "entry.1786373935": "1970-01-01T00:00:01.000Z",
		"entry.1435222878": "7", "entry.1923382787": "0",
		"entry.1031876973": await checkCode("batch-blast", 1, 7, 0, player),
		"entry.1789119721": expect.stringMatching(/^[a-f0-9-]{36}$/), "entry.424408468": "0",
	});
	expect(savedReceipts()[0].run.points).toBe(0);
});
