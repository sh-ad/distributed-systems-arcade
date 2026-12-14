import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArcadeTopbar } from "./ui/ArcadeTopbar";
import { ScoreReceipt } from "./ScoreReceipt";
import { beginAttempt } from "./score";
import html from "./index-factory.html?raw";

export function IndexStation({ seed, home }: { seed: number; home: () => void }) {
	const frame = useRef<HTMLIFrameElement>(null);
	const [target, setTarget] = useState<HTMLElement | null>(null);
	useEffect(() => {
		const iframe = frame.current!;
		let lastStart: number | undefined;
		function rendered() {
			const slot = iframe.contentDocument?.querySelector<HTMLElement>("[data-annual-score]") ?? null;
			if (slot && slot.dataset.practice !== "true" && lastStart !== Number(slot.dataset.start)) {
				lastStart = Number(slot.dataset.start);
				beginAttempt("index-factory", lastStart);
			}
			setTarget(slot);
		}
		iframe.addEventListener("annual-render", rendered);
		return () => iframe.removeEventListener("annual-render", rendered);
	}, []);
	return <main className="index-station">
		<ArcadeTopbar title="Index Factory" onHome={home} />
		<iframe ref={frame} title="Index Factory" srcDoc={html.replace('const fixedSeed = Number(address.get("seed") ?? 1207) >>> 0;', "const fixedSeed = " + seed + ";")} style={{ border: 0, flex: 1, width: "100%", minHeight: 0 }} />
		{target && createPortal(target.dataset.practice === "true" ? <p>Тренировка · вне зачёта</p> : <ScoreReceipt seed={Number(target.dataset.seed)} game="index-factory" points={Number(target.dataset.annualScore)} time={Number(target.dataset.end)} />, target)}
	</main>;
}
