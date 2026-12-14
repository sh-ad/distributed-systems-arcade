// Feature suites start after the introductory reading. The entry suite exercises the actual dialog.
export async function skipGameIntros(page) {
	await page.addInitScript(() => {
		if (window.parent !== window) return;
		try {
			for (const game of ["exactly-once", "batch-blast", "retry-storm", "release-manager", "network-sweeper", "index-factory"])
				localStorage.setItem("dsa.intro.1." + game, "done");
		} catch { /* Some suites exercise restricted storage. */ }
	});
}
