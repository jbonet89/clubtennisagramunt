// Isolated browser check with mocked API responses. No live accounts or bookings.
import { chromium } from "@playwright/test";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { DateTime } from "luxon";
const preview = "app/[locale]/portal-verification";
const port = 3107;
let server;
let browser;
try {
  await mkdir(preview, { recursive: true });
  await mkdir("artifacts/portal", { recursive: true });
  await writeFile(`${preview}/page.tsx`, `import {BookingDashboard} from '@/components/booking-dashboard';
import {MemberShell} from '@/components/member-shell';
import {getMemberCopy} from '@/messages/members';
import {AdminPanel} from '@/components/admin-panel';
export default async function Preview({searchParams}:{searchParams:Promise<{section?:string;lang?:string}>}){const p=await searchParams;if(p.section==='admin')return <div className="member-app"><div className="member-workspace"><AdminPanel locale="ca" tab="convidats" returnSection="reserve" /></div></div>;const locale=(p.lang??'ca') as 'ca'|'es'|'en';const copy=getMemberCopy(locale);const profile={id:'10000000-0000-4000-8000-000000000001',full_name:'Anna Soler',email:'preview@example.test',role:'member',member_active:true};return <MemberShell locale={locale} section="socis" copy={copy} memberName={profile.full_name}><BookingDashboard section={(p.section??'reserve') as 'reserve'} locale={locale} copy={copy} profile={profile} courts={[{id:'20000000-0000-4000-8000-000000000001',name:'Pista 1',surface:'clay',status:'active'},{id:'20000000-0000-4000-8000-000000000002',name:'Pista 2',surface:'clay',status:'active'},{id:'20000000-0000-4000-8000-000000000003',name:'Pista 3',surface:'hardcourt',status:'active'}]} settings={{opening_minute:480,closing_minute:1380,booking_horizon_days:14}} initialMembers={[]} initialBookings={[{id:"future",court_id:"20000000-0000-4000-8000-000000000001",court_name:"Pista 1",players:"Anna Soler · Joan Puig",start_time:'${DateTime.now().setZone("Europe/Madrid").plus({days:1}).set({hour:18,minute:30,second:0,millisecond:0}).toISO()}',end_time:'${DateTime.now().setZone("Europe/Madrid").plus({days:1}).set({hour:19,minute:30,second:0,millisecond:0}).toISO()}' ,status:"confirmed",payment_status:"free_member",match_format:"singles"},{id:'historical',court_id:'court',court_name:'Pista 1',players:'Anna Soler · Marta Rius',start_time:'2025-10-03T08:00:00Z',end_time:'2025-10-03T09:00:00Z',status:'confirmed',payment_status:'free_member',match_format:'singles',participants:[{kind:'member',member_id:profile.id,name:profile.full_name},{kind:'guest',name:'Marta Rius'}]}]}/></MemberShell>;}`);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", String(port)], {
    stdio: "ignore",
    windowsHide: true,
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "portal-verification",
    },
  });
  const url=`http://127.0.0.1:${port}/ca/portal-verification`;
  for(let i=0;i<90;i++) { try { if((await fetch(url)).ok) break; } catch {} await new Promise(r=>setTimeout(r,1000)); }
  browser=await chromium.launch();
  for(const [name,width,height] of [["desktop",1440,1000],["mobile",390,844]]) {
    const page=await browser.newPage({viewport:{width,height}});
    const errors=[]; page.on("pageerror",e=>errors.push(e.message)); page.on("console",m=>{if(m.type()==="error") console.log("Browser console:",m.text());});
    let submitted;
    let bookingAttempts = 0;
    let finishBooking;
    const bookingResponse = new Promise(resolve => { finishBooking = resolve; });
    await page.route("**/api/bookings**",async route=>{
      if (route.request().method() === "GET") {
        const date = DateTime.now().setZone("Europe/Madrid").plus({days: 1}).startOf("day");
        const court_id = "20000000-0000-4000-8000-000000000001";
        const occupied = [[12, false], [18, true]].map(([hour, mine]) => ({
          court_id,
          start_time: date.set({hour}).toISO(),
          end_time: date.set({hour: hour + 1}).toISO(),
          mine,
        }));
        return route.fulfill({json:{occupied}});
      }
      if (++bookingAttempts === 1) return route.fulfill({status:503,json:{error:"error"}});
      submitted=route.request().postDataJSON();
      await bookingResponse;
      return route.fulfill({status:201,json:{booking:{id:"new-booking",court_id:submitted.courtId,court_name:"Pista 3",players:submitted.players,start_time:submitted.startTime,end_time:DateTime.fromISO(submitted.startTime).plus({minutes:submitted.duration}).toISO(),status:"confirmed",payment_status:"free_member",match_format:submitted.matchFormat,participants:submitted.participants}}});
    });
    let searchAttempts = 0;
    await page.route("**/api/members?**", route => {
      const query = new URL(route.request().url()).searchParams.get("q");
      const joan = { id: "30000000-0000-4000-8000-000000000001", full_name: "Joan Puig" };
      if (query === "Joan" && ++searchAttempts === 1) return route.fulfill({ status: 503 });
      return route.fulfill({ json: { members: query === "Joan" ? [joan] : [] } });
    });
    await page.route("**/api/admin",route=>route.fulfill({json:{sections:[{id:"resum",enabled:true},{id:"convidats",enabled:true}],convidats:[{name:"Marta Rius",appearances:3,last_played:"2026-10-30T08:00:00Z"}]}}));
    await page.route("**/api/activity",route=>route.fulfill({json:{results:[{booking_id:"historical",sets:[[6,4],[6,3]]}]}}));
    await page.goto(url);
    const nextMatch = page.getByRole("region", { name: "El teu proper partit" });
    const newBooking = "Nova reserva";
    const shareLabel = "Compartir al grup de WhatsApp";
    const calendarLabel = "Afegir al calendari";
    const settingsLabel = "Configura les notificacions";
    async function checkBookingActions(card, interval) {
      const shareHref = await card.getByRole("link", { name: shareLabel }).getAttribute("href");
      if (!new URL(shareHref).searchParams.get("text").includes(interval)) {
        throw Error("The WhatsApp link must contain the displayed booking interval");
      }
      const download = page.waitForEvent("download");
      await card.getByRole("button", { name: calendarLabel }).click();
      if ((await download).suggestedFilename() !== "reserva-cta.ics") {
        throw Error("The booking must download a calendar reminder");
      }
      const settings = await card.getByRole("link", { name: settingsLabel }).getAttribute("href");
      if (settings !== "/ca/socis?section=account&tab=notifications" ||
          !(await card.textContent()).includes("30 o 60 min")) {
        throw Error("The booking must show the reminder timing and link to notification settings");
      }
    }
    await checkBookingActions(nextMatch, "18:30 - 19:30 h");
    await page.screenshot({path:`artifacts/portal/next-match-${name}.png`});
    await nextMatch.getByRole("button", { name: newBooking, exact: true }).click();
    const tomorrow = DateTime.now().setZone("Europe/Madrid").setLocale("ca").plus({days:1});
    const quickDays = page.getByRole("group", { name: "Data de joc" });
    const moreDays = quickDays.getByRole("button", { name: /^Altres dates/ });
    const dateTiles = quickDays.getByRole("button");
    if (await dateTiles.count() !== 6) throw Error("Expected five quick dates and a calendar button");
    for (let i = 0; i < 5; i++) {
      const date = tomorrow.plus({days: i - 1});
      const month = date.toLocaleString({month: "short"});
      const label = await dateTiles.nth(i).locator("strong").textContent();
      if (label?.toLocaleLowerCase("ca") !== `${date.day} ${month}`) throw Error("Quick dates must show their day and month");
    }
    const later = tomorrow.plus({days: 13});
    await moreDays.click();
    const calendar = page.getByRole("dialog", {name: "Altres dates"});
    await calendar.waitFor();
    const dateName = (day) => day.toLocaleString({weekday: "long", day: "numeric", month: "long", year: "numeric"});
    const today = tomorrow.minus({days: 1});
    if (today.day > 1) {
      const past = calendar.getByRole("button", {name: dateName(today.minus({days: 1})), exact: true});
      if (!await past.isDisabled()) throw Error("Past dates must be disabled");
    }
    if (!later.hasSame(today, "month")) await calendar.getByRole("button", {name: "Mes següent"}).click();
    if (later.day < later.daysInMonth) {
      const beyond = calendar.getByRole("button", {name: dateName(later.plus({days: 1})), exact: true});
      if (!await beyond.isDisabled()) throw Error("Dates beyond the booking horizon must be disabled");
    }
    await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
    await page.screenshot({path:`artifacts/portal/calendar-${name}.png`});
    await calendar.getByRole("button", {name: dateName(later), exact: true}).click();
    if (await calendar.isVisible()) throw Error("Calendar stays open after choosing a date");
    const trigger = page.locator(".time-picker-trigger");
    const region = page.locator(".time-picker-region");
    const blocks = page.locator(".time-picker-blocks");
    await blocks.waitFor();
    if (await trigger.getAttribute("aria-expanded") !== "true") throw Error("Other dates must open availability");
    if (await moreDays.getAttribute("aria-pressed") !== "true") throw Error("Other dates tile must show selection");
    const date = tomorrow.toLocaleString({weekday: "long", day: "numeric", month: "long"});
    await quickDays.getByRole("button", {name: date, exact: true}).click();
    const roster = page.getByRole("region", { name: "Participants" });
    await roster.getByText("1 de 2 afegits", { exact: true }).waitFor();
    await roster.screenshot({ path: `artifacts/portal/participants-singles-${name}.png` });
    await roster.getByRole("button", { name: "Dobles · 4", exact: true }).click();
    const rows = roster.locator(".participant-row");
    if (await rows.count() !== 3) throw Error("Doubles needs three additional players");
    await roster.getByText("1 de 4 afegits", { exact: true }).waitFor();
    const search = roster.getByRole("searchbox", { name: "Cerca un soci pel nom" });
    await search.fill("Joan");
    await roster.getByText("No s’ha pogut cercar.", { exact: true }).waitFor();
    await roster.getByRole("button", { name: "Torna-ho a provar" }).click();
    const result = roster.getByRole("button", { name: "Joan Puig", exact: true });
    await result.waitFor();
    await roster.evaluate(el => el.scrollIntoView({ block: "center" }));
    await roster.screenshot({ path: `artifacts/portal/participants-search-${name}.png` });
    await search.press("Tab");
    if (!await result.evaluate(el => el === document.activeElement)) throw Error("Search results must be reachable by keyboard");
    await result.press("Enter");
    await roster.getByText("2 de 4 afegits", { exact: true }).waitFor();
    const edit = rows.first().getByRole("button", { name: /Canvia/ });
    if (!await edit.evaluate(el => el === document.activeElement)) throw Error("Choosing a member must restore focus to their row");
    await edit.click();
    if (await search.inputValue() !== "Joan Puig") throw Error("Editing must preserve the chosen member");
    await rows.first().getByRole("button", { name: /Fet/ }).click();
    for (const [i, guest] of [[1, "Marta Rius"], [2, "Pau Vila"]]) {
      const row = rows.nth(i);
      await row.getByRole("button", { name: /Afegeix/ }).click();
      if (i === 1) {
        await search.fill("Joan");
        await roster.getByText("No s’han trobat socis disponibles.").waitFor();
        if (await result.count()) throw Error("An added member must be excluded");
      }
      await row.getByRole("combobox", { name: "Tipus de jugador" }).selectOption("guest");
      await row.getByLabel("Nom i cognoms del convidat", { exact: true }).fill(guest);
      await row.getByRole("button", { name: /Fet/ }).click();
    }
    await roster.getByText("4 de 4 afegits", { exact: true }).waitFor();
    await roster.screenshot({ path: `artifacts/portal/participants-doubles-${name}.png` });
    const slot = (start) => blocks.locator("button").filter({hasText: new RegExp(`^${start}$`)});
    const selectedBlocks = () => blocks.locator("[data-in-selection=true]").allTextContents();
    await slot("08:00").waitFor();
    for (const unavailable of ["11:30", "12:00", "18:00", "22:30"]) {
      if (!await slot(unavailable).isDisabled()) throw Error(`Unavailable start offered: ${unavailable}`);
    }
    const legend = page.locator(".time-picker-legend");
    for (const [time, state, label] of [["08:00", "free", "Lliure"], ["12:00", "busy", "Ocupat"], ["18:00", "mine", "Reservat per mi"]]) {
      const key = legend.getByText(label, {exact: true});
      await key.waitFor();
      if (await slot(time).getAttribute("data-state") !== state) throw Error(`Wrong status for ${time}`);
      const background = el => getComputedStyle(el).backgroundColor;
      if (await slot(time).evaluate(background) !== await key.locator(".time-picker-swatch").evaluate(background)) {
        throw Error(`Legend and time colors differ for ${state}`);
      }
    }
    const openHeight = await region.evaluate(el => el.getBoundingClientRect().height);
    await slot("08:00").click();
    if (!await blocks.isVisible() || (await selectedBlocks()).join() !== "08:00,08:30") {
      throw Error("Both selected blocks must stay visible at the start of collapse");
    }
    if (!await trigger.evaluate(el => document.activeElement === el) || await region.getAttribute("inert") === null) {
      throw Error("Collapsing must return focus to the trigger and disable the grid");
    }
    await page.waitForFunction(height => {
      const current = document.querySelector(".time-picker-region").getBoundingClientRect().height;
      return current > 0 && current < height;
    }, openHeight);
    await blocks.waitFor({ state: "hidden" });
    if (await region.evaluate(el => el.getBoundingClientRect().height) !== 0) throw Error("The closed grid must leave no gap");
    if (!(await trigger.textContent()).includes("08:00 – 09:00")) throw Error("Committed interval missing");
    if (await trigger.evaluate(el => getComputedStyle(el).backgroundColor) !== "rgb(0, 31, 157)") throw Error("Selected time must be blue");
    await trigger.click();
    if ((await selectedBlocks()).join() !== "08:00,08:30") throw Error("60 minutes must highlight both half-hour blocks");
    await page.locator(".time-picker-panel").scrollIntoViewIfNeeded();
    await page.screenshot({path:`artifacts/portal/time-picker-${name}.png`});
    await slot("22:00").click();
    await trigger.click();
    if ((await selectedBlocks()).join() !== "22:00,22:30") throw Error("Selection must include the last half hour before closing");
    await page.getByRole("combobox",{name:"Durada",exact:true}).selectOption("90");
    await slot("08:30").click();
    await trigger.click();
    if ((await selectedBlocks()).join() !== "08:30,09:00,09:30") throw Error("90 minutes must highlight all three half-hour blocks");
    await slot("08:30").focus();
    await page.keyboard.press("Escape");
    await blocks.waitFor({ state: "hidden" });
    if (!(await trigger.textContent()).includes("08:30 – 10:00")) throw Error("Escape must collapse and preserve the time");
    const quick = page.locator(".court-options button[data-surface=hardcourt]");
    await quick.click();
    if (await quick.evaluate(el => getComputedStyle(el).backgroundColor) !== "rgb(0, 31, 157)") throw Error("Quick must select blue");
    await slot("08:30").click();
    await page.evaluate(()=>document.fonts.ready);
    await page.addStyleTag({content:"nextjs-portal{display:none!important}"}); await page.evaluate(()=>window.scrollTo(0,0)); await page.screenshot({path:`artifacts/portal/reserve-${name}.png`,fullPage:true});
    if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error(`Overflow ${name}`);
    const submit = page.getByRole("button", {name: "Confirma la reserva gratuïta"});
    const receipt = page.getByTestId("booking-confirmation");
    await submit.click();
    const failure = page.locator(".booking-form").getByRole("alert");
    await failure.waitFor();
    if (await receipt.isVisible() || !await submit.isEnabled()) throw Error("Failed booking must stay on the form and remain retryable");
    await submit.click();
    const pending = page.getByRole("button", {name: "Confirmant la reserva…"});
    await pending.waitFor();
    if (!await pending.isDisabled() || await receipt.isVisible()) throw Error("Saving must prevent a second submission and wait for success");
    finishBooking();
    await receipt.waitFor();
    const heading = receipt.getByRole("heading", {level: 1, name: "Reserva confirmada i desada"});
    if (!await heading.evaluate(el => document.activeElement === el && el.getBoundingClientRect().bottom < innerHeight)) {
      throw Error("Booking confirmation heading must receive focus and be brought into view");
    }
    if (await page.locator(".booking-form").count()) throw Error("Confirmation must replace the form");
    const receiptText = await receipt.textContent();
    for (const value of ["Pista 3", "08:30 - 10:00 h", "Anna Soler", "Joan Puig", "Marta Rius", "Pau Vila"]) {
      if (!receiptText.includes(value)) throw Error(`Booking confirmation is missing ${value}`);
    }
    await checkBookingActions(receipt, "08:30 - 10:00 h");
    if(submitted.matchFormat!=="doubles" || submitted.participants.filter(p=>p.kind==='guest').length!==2 || !submitted.participants[0].member_id) throw Error('Wrong participant payload');
    await page.screenshot({path:`artifacts/portal/confirmation-${name}.png`});
    await receipt.getByRole("button", {name: newBooking, exact: true}).click();
    await submit.waitFor();
    if (await receipt.isVisible() || await submit.isEnabled()) throw Error("New booking must return to a fresh form");
    if (!await page.locator("#new-booking-title").evaluate(el => document.activeElement === el)) throw Error("New booking must restore focus to the form view");
    if (await page.getByRole("combobox", {name:"Durada", exact:true}).inputValue() !== "60") throw Error("New booking must reset the duration");
    if (await page.locator(".court-options button").first().getAttribute("aria-pressed") !== "true" || await dateTiles.first().getAttribute("aria-pressed") !== "true") throw Error("New booking must reset court and day");
    if (await page.locator(".participant-row").count() !== 1 || await page.getByLabel("Cerca un soci pel nom").inputValue() !== "") throw Error("New booking must clear participants");
    if (await trigger.getAttribute("aria-expanded") !== "false" || await trigger.getAttribute("data-selected") !== "false") throw Error("New booking must clear the time");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await quickDays.getByRole("button", { name: date, exact: true }).click();
    await slot("08:00").click();
    if (await blocks.isVisible() || await region.evaluate(el => el.getBoundingClientRect().height) !== 0) {
      throw Error("Reduced motion must close the time picker immediately");
    }
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(url+'?section=bookings');
    const actions = page.getByTestId("booking-future").locator(".booking-card-actions");
    const calendarAction = actions.getByRole("button", { name: "Afegir al calendari amb recordatori" });
    await calendarAction.waitFor();
    const styles = await actions.locator("a, button").evaluateAll(elements => elements.map(el => {
      const style = getComputedStyle(el);
      const { width, height } = el.getBoundingClientRect();
      return { width, height, border: style.borderTopWidth, radius: style.borderTopLeftRadius };
    }));
    if (styles.length !== 3 || styles.some(style =>
      style.width !== styles[0].width || style.height !== styles[0].height ||
      style.height < 44 || style.border !== "1px" || style.radius !== styles[0].radius
    )) throw Error("Reservation actions must share the same outlined button styling");
    const calendarDownload = page.waitForEvent("download");
    await calendarAction.click();
    if ((await calendarDownload).suggestedFilename() !== "reserva-cta.ics") throw Error("Calendar reminder download failed");
    await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
    await page.screenshot({path:`artifacts/portal/upcoming-bookings-${name}.png`,fullPage:true});
    await page.getByRole('button',{name:'Historial i cancel·lacions',exact:true}).click();
    await page.getByTestId('booking-historical').waitFor();
    await page.addStyleTag({content:"nextjs-portal{display:none!important}"}); await page.evaluate(()=>window.scrollTo(0,0)); await page.screenshot({path:`artifacts/portal/bookings-${name}.png`,fullPage:true});
    await page.goto(url+'?section=matches');
    await page.locator('.match-result [data-outcome=win]').waitFor();
    await page.addStyleTag({content:"nextjs-portal{display:none!important}"}); await page.evaluate(()=>window.scrollTo(0,0)); await page.screenshot({path:`artifacts/portal/matches-${name}.png`,fullPage:true});
    for(const [lang,title] of [["es","Partidos y estadísticas"],["en","Matches and statistics"]]) {
      await page.goto(url+'?section=matches&lang='+lang);
      await page.getByRole('heading',{name:title,exact:true}).waitFor();
    }
    if (name === "mobile") {
      await page.setViewportSize({ width: 320, height: 700 });
      for (const [lang, title, action] of [["es", "Participantes", "Nueva reserva"], ["en", "Participants", "New booking"]]) {
        await page.goto(url + "?lang=" + lang);
        await page.getByRole("button", {name: action, exact: true}).click();
        const narrowRoster = page.getByRole("region", { name: title });
        await narrowRoster.waitFor();
        const overflow = await narrowRoster.evaluate(el => el.scrollWidth > el.clientWidth);
        if (overflow) throw Error(`Participant controls overflow at 320px in ${lang}`);
      }
      await page.setViewportSize({ width, height });
    }
    await page.goto(url+'?section=admin');
    await page.getByText('Marta Rius',{exact:true}).waitFor();
    const downloadPromise=page.waitForEvent('download');
    await page.getByRole('button',{name:'Exportar CSV',exact:true}).click();
    const download=await downloadPromise;
    if(download.suggestedFilename()!=='convidats-cta.csv')throw Error('CSV export failed');
    await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:`artifacts/portal/guests-${name}.png`,fullPage:true});
    if(errors.length) throw Error(errors.join('\n'));
    console.log(`${name}: monthly calendar, availability legend, 60/90-minute highlighting, conflicts/closing, collapse/Escape, blue Quick, participant search and editing, booking confirmation, new booking reset, history and results OK`);
    await page.close();
  }
} finally {
  await browser?.close();
  server?.kill();
  await rm(preview,{recursive:true,force:true});
  // Remove only this temporary route's generated types, then refresh the route map.
  await rm(".next/types/app/[locale]/portal-verification",{recursive:true,force:true});
  spawnSync(process.execPath,["node_modules/next/dist/bin/next","typegen"],{stdio:"ignore",windowsHide:true});
}


