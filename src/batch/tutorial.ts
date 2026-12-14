import { getDispatchPreview, type BatchBlastState } from "../sim/batchBlast";
export const seconds = (ticks: number) =>
	(ticks / 10).toLocaleString("ru-RU", {
		maximumFractionDigits: 1,
		minimumFractionDigits: 1,
	});
export const timer = (tick: number) =>
	Math.floor(tick / 600)
		.toString()
		.padStart(2, "0") +
	":" +
	(Math.floor(tick / 10) % 60).toString().padStart(2, "0");
export function tip(
	s: BatchBlastState,
	aiming: boolean,
	id: string | undefined,
) {
	const event = s.events
		.filter((e) => e.type === "failed" && e.tick >= s.tick - 18)
		.at(-1);
	if (s.match) return s.match.depth > 1
		? "Края сомкнулись! Следующая группа готова к отправке."
		: "Совпадение! Одноцветные посылки отправятся вместе.";
	if (event) {
		const reason = s.operations[event.ids[0]].failure;
		if (reason === "exit") return "Посылка сошла с края. Нажми на следующую группу у выхода, чтобы спасти её.";
		return reason === "overflow" ? "Буфер заполнен. Прибывшая посылка потеряна." : "Кольцо погасло. Клиент перестал ждать.";
	}
	if (s.level === 1 && !s.batches.length && !s.started && !aiming)
		return "Добавь шар к паре того же цвета на ленте. Тройка отправится сама.";
	if (aiming) return "Выбери стык у своего цвета или смени снаряд.";
	if (s.processor) {
		const b = s.processor.batch;
		if (b.operationIds.length >= 3 && s.tick - b.dispatchedTick < 16)
			return (
				"Один конверт на всех. " +
				b.costUnits +
				" вместо " +
				(b.operationIds.length * 4 + b.costUnits - 4) +
				" ед. работы."
			);
		return (
			"Обработчик занят ещё " +
			seconds(Math.max(0, b.finishTick - s.tick)) +
			" с. Можно стрелять."
		);
	}
	if (id && s.chain.includes(id)) {
		const preview = getDispatchPreview(s, id);
		return (
			"В батче ×" +
			preview.ids.length +
			" · " +
			preview.cost +
			" вместо " +
			preview.baseline +
			" ед. работы."
		);
	}
	if (
		s.chain.some(
			(key) =>
				(s.operations[key].deadlineTick - s.tick) /
					(s.operations[key].deadlineTick - s.operations[key].arrivedTick) <=
				0.3,
		)
	)
		return "Кольцо тает. Группу можно отправить уже сейчас.";
	if (s.ingress.length === s.config.ingressCapacity)
		return "Вход полон. Выстрели, чтобы освободить место.";
	if (s.level === 3 && !s.batches.length)
		return "Попади в пару на изгибе. Во второй половине посылки придут чаще.";
	if (s.level === 2 && !s.batches.length)
		return "Следи за кольцом. Срочную посылку можно отправить одну.";
	return s.chain.length
		? "Коснись группы, чтобы отправить."
		: "Следующая посылка скоро на входе.";
}
