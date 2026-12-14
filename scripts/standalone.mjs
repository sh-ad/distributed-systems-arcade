import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../dist/", import.meta.url);
let html = await readFile(new URL("index.html", root), "utf8");
const entry = html.match(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/);
const style = html.match(
	/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/,
);
if (!entry || !style) throw new Error("Не удалось найти файлы сборки Vite");
const asset = (path) =>
	readFile(new URL(path.replace(/^\//, ""), root), "utf8");
const [js, css] = await Promise.all([asset(entry[1]), asset(style[1])]);
html = html.replace(
	entry[0],
	() =>
		'<script type="module">' +
		js.replace(/<\/script/gi, "<\\/script") +
		"</script>",
);
const fontLicense = await readFile(
	new URL("../src/ui/assets/Tektur-OFL.txt", import.meta.url),
	"utf8",
);
html = html.replace(
	style[0],
	() => "<style>/*! " + fontLicense + " */\n" + css + "</style>",
);
await writeFile(new URL("assets/Tektur-OFL.txt", root), fontLicense);
await writeFile(new URL("arcade.html", root), html);
