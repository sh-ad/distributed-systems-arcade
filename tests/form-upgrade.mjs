import { chromium } from "playwright";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const browser = await chromium.launch();
try {
 const page = await browser.newPage();
 page.setDefaultTimeout(4000);
 const url = "https://sh-ad.github.io/distributed-systems-arcade/";
 const html = await readFile("dist/arcade.html","utf8");
 const sent = [];
 await page.route("**/*", async route => {
  const request = route.request();
  if(request.url() === url) return route.fulfill({contentType:"text/html",body:html});
  if(request.url().startsWith("https://docs.google.com/forms/") && request.method()==="POST") {
   sent.push(new URLSearchParams(request.postData()));
   return route.fulfill({contentType:"text/html",body:"Test reply"});
  }
  return route.abort();
 });
 const player={first:"Тест",last:"Пример",code:"TEST2"};
 const old={game:"batch-blast",run:{player,start:100,end:112,points:37}};
 const history=JSON.stringify([old,{game:"index-factory",run:{...old.run,id:"new",points:42}}]);
 await page.addInitScript(({player,history})=>{
  localStorage.setItem("dsa.player",JSON.stringify(player));
  localStorage.setItem("dsa.score.1.history",history);
 },{player,history});
 await page.goto(url);
 await page.getByText("Рекорды",{exact:true}).first().click();
 assert.equal(sent.length,0);
 await page.getByText(/Отправить партии до обновления/).click();
 await page.getByText(/Обработано 1 из 1/).waitFor();
 assert.equal(sent.length,1);
 assert.equal(sent[0].get("entry.1923382787"),"37");
 assert.equal(sent[0].get("entry.188013976"),"TEST2");
 assert.equal(await page.evaluate(()=>localStorage.getItem("dsa.score.1.history")),history);
 console.log("Old receipt sent once to mock, new receipt excluded, stored history intact");
} finally {await browser.close()}
