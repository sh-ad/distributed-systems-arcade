// Feature suites start after the introductory reading. The entry suite exercises the actual dialog.
export async function skipGameIntros(page, registered = true) {
	await page.addInitScript(registered => {
		if (window.parent !== window) return;
		try {
			if (registered) localStorage.setItem("dsa.player", JSON.stringify({first: "Ирина", last: "Ли"}));
			for (const game of ["exactly-once", "batch-blast", "retry-storm", "release-manager", "network-sweeper", "index-factory"])
				localStorage.setItem("dsa.intro.1." + game, "done");
		} catch { /* Some suites exercise restricted storage. */ }
	}, registered);
}
