import { useEffect, useRef, useState } from "react";
import { resultFields, resultsEndpoint, type SavedReceipt } from "./score";
import { gameBriefs } from "./ui/gameBriefs";

type Reply = { title: string; error?: string };

export function ResendResults({ receipts }: { receipts: SavedReceipt[] }) {
	const [replies, setReplies] = useState<Reply[]>([]);
	const [busy, setBusy] = useState(false);
	const [total, setTotal] = useState(0);
	const container = useRef<HTMLDivElement>(null);
	const active = useRef<AbortController | null>(null);
	useEffect(() => () => active.current?.abort(), []);

	const previous = receipts.filter(({run}) => !run.id);
	async function resend(batch: SavedReceipt[]) {
		if (active.current) return;
		const controller = new AbortController();
		active.current = controller;
		setBusy(true);
		setTotal(batch.length);
		setReplies([]);
		container.current?.replaceChildren();
		for (const { game, run } of batch) {
			if (controller.signal.aborted) return;
			const title = [gameBriefs[game].name, run.player?.code, new Date(run.start * 1000).toLocaleString("ru-RU"), (run.points ?? 0) + " очк."].filter(Boolean).join(" · ");
			try {
				const fields = await resultFields(game, run);
				if (!navigator.onLine) throw new Error("Нет подключения к интернету.");
				if (!container.current || controller.signal.aborted) return;
				await showFormReply(container.current, title, fields, controller.signal);
				if (!controller.signal.aborted) setReplies(prev => [...prev, { title }]);
			} catch (error) {
				if (!controller.signal.aborted) setReplies(prev => [...prev, { title, error: error instanceof Error ? error.message : "Не удалось открыть ответ формы." }]);
			}
		}
		if (!controller.signal.aborted) setBusy(false);
		active.current = null;
	}

	return <section aria-label="Отправка результатов">
		{previous.length > 0 && <button type="button" disabled={busy} onClick={() => resend(previous)}>Отправить партии до обновления ({previous.length})</button>}
		<button type="button" disabled={busy || !receipts.length} onClick={() => resend(receipts)}>Повторно отправить все результаты в форму</button>
		{receipts.length > 0 && <p>Попыток в истории: {receipts.length}. Повторная отправка добавляет строки в таблицу.</p>}
		{total > 0 && <p role="status">{busy ? "Отправляем" : "Обработано"} {replies.length} из {total}. Сообщение Google под каждой попыткой показывает, приняла ли её форма.</p>}
		{replies.filter(reply => reply.error).map((reply, i) => <p key={i} role="alert"><strong>{reply.title}</strong> · {reply.error}</p>)}
		<div ref={container} />
	</section>;
}

// The browser cannot read Google's cross-origin reply. Display the actual confirmation document.
async function showFormReply(container: HTMLElement, title: string, fields: URLSearchParams, signal: AbortSignal) {
	const section = document.createElement("section");
	const heading = document.createElement("h3");
	heading.textContent = title;
	const frame = document.createElement("iframe");
	frame.name = crypto.randomUUID();
	frame.title = "Ответ Google Формы · " + title;
	frame.style.cssText = "width:100%;height:230px;border:0;background:white;color-scheme:light";
	const form = document.createElement("form");
	form.method = "POST";
	form.action = resultsEndpoint + "?embedded=true&hl=ru";
	form.target = frame.name;
	for (const [name, value] of fields) {
		const field = document.createElement("input");
		field.type = "hidden";
		field.name = name;
		field.value = value;
		form.append(field);
	}
	section.append(heading, frame, form);
	await new Promise<void>((resolve, reject) => {
		let submitted = false;
		const finish = (message?: string) => {
			clearTimeout(timer);
			frame.onload = null;
			frame.onerror = null;
			signal.removeEventListener("abort", cancel);
			form.remove();
			if (message) reject(new Error(message));
			else resolve();
		};
		const cancel = () => finish("Отправка прервана.");
		const timer = window.setTimeout(() => finish("Ответ формы не получен вовремя. Проверьте таблицу перед повтором."), 15000);
		signal.addEventListener("abort", cancel, { once: true });
		frame.onerror = () => finish("Не удалось загрузить ответ Google Формы.");
		frame.onload = () => {
			if (submitted) return finish();
			submitted = true;
			form.submit();
		};
		container.append(section);
	});
}
