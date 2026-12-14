import { won, type RetryStormState } from "../sim/retryStorm";
import type { Medal } from "./progress";
export function medalFor(s: RetryStormState): Medal | null {
	if (!won(s)) return null;
	const ratio = s.metrics.answered / s.metrics.originals;
	return ratio >= 0.96 && s.metrics.leaks <= 2
		? "gold"
		: ratio >= 0.86
			? "silver"
			: "bronze";
}
