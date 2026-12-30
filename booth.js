// The page works without this file; it adds the booth, the story, the occasions, the loose prints and the frames.
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/* ---------- Titles: every visit writes other ones into the pictures, suited to the occasion and the people ---------- */

const language = document.documentElement.lang;
const lettering = JSON.parse($("#titles").textContent);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

const today = (style) => new Date().toLocaleDateString(language, { dateStyle: style });
const dates = {
  NUMBERS: () => today("medium").toLocaleUpperCase(language),
  WORDS: () => today("long"),
  CAPITALS: () => today("long").toLocaleUpperCase(language),
  STAMP: () => `'${new Date().toLocaleDateString("sv").slice(2).replaceAll("-", " ")}`,
};

/** Everybody gets a turn before a name comes back. */
const waiting = { women: [], men: [] };
function firstName(kind) {
  if (!waiting[kind].length) waiting[kind] = [...lettering[kind]];
  return waiting[kind].splice(Math.floor(Math.random() * waiting[kind].length), 1)[0];
}

/** who: the people in the picture, "w" only women, "wm" women and men. */
function makeTitle(occasion, who = "wm", not = "") {
  const now = new Date();
  const kinds = who === "w" ? ["women", "women"] : pick([["women", "men"], ["men", "women"]]);
  const parts = {
    couple: () => kinds.map(firstName).join(" & "),
    name: () => firstName(kinds[0]),
    age: () => pick([30, 40]),
    year: () => now.getFullYear(),
    // Like the app: from July on the next one.
    coming: () => now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0),
  };
  let title;
  do title = pick(lettering.titles[occasion]).replace(/{(\w+)}/g, (_, part) => parts[part]());
  while (title === not);
  return title;
}

async function decoded(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

/** One line on a canvas, like the app draws it: too long texts get smaller. Returns how far it reaches up and down. */
function drawLine(pen, { font, size, color, x, y, width = Infinity, anchor, tracking = 0, rotate = 0, glow = false }, words) {
  pen.save();
  pen.font = `400 ${size}px "${font}"`;
  const natural = pen.measureText(words).width + tracking * size * words.length;
  const fitted = natural > width ? (size * width) / natural : size;
  pen.font = `400 ${fitted}px "${font}"`;
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = pen.measureText(words);
  pen.fillStyle = color;
  if (glow) [pen.shadowColor, pen.shadowBlur] = [color, fitted * 0.26];
  pen.translate(x, y);
  pen.rotate((rotate * Math.PI) / 180);
  // Letter by letter only where the letters are spaced: script fonts need their connections.
  const parts = tracking ? [...words] : [words];
  const widths = parts.map((part) => pen.measureText(part).width + tracking * fitted);
  const whole = widths.reduce((sum, w) => sum + w, 0);
  let at = { start: 0, middle: -whole / 2, end: -whole }[anchor];
  parts.forEach((part, i) => {
    pen.fillText(part, at, 0);
    at += widths[i];
  });
  pen.restore();
  return { up, down, half: whole / 2 };
}

const shared = {}; // titles that several pictures have in common
const written = {}; // file name -> address of the picture with its title

async function writeOn(name, src) {
  const { occasion, who, like, texts } = lettering.pictures[name];
  const image = await decoded(src);
  await Promise.all(texts.map((line) => document.fonts.load(`${line.size}px "${line.font}"`)));
  const title = like ? (shared[like] ??= makeTitle(occasion, who)) : makeTitle(occasion, who);
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
  const pen = canvas.getContext("2d");
  pen.drawImage(image, 0, 0);
  const [heading, date] = texts;
  const above = drawLine(pen, heading, heading.caps ? title.toLocaleUpperCase(language) : title);
  if (date) {
    const words = dates[date.date]();
    if (!date.rotate) {
      // Like the app: letters like p and y push the date down.
      const below = drawLine(new OffscreenCanvas(1, 1).getContext("2d"), date, words);
      const slope = Math.tan((Math.abs(heading.rotate ?? 0) * Math.PI) / 180) * below.half;
      date.y = Math.max(date.y, heading.y + above.down + slope + heading.size * 0.05 + below.up);
    }
    drawLine(pen, date, words);
  }
  return URL.createObjectURL(await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.93)));
}

/** Replaces a picture by the same one with a title. */
async function letter(image) {
  const name = image.src.split("/").at(-1).replace(".webp", "");
  if (!(name in lettering.pictures)) return;
  image.src = await (written[name] ??= writeOn(name, image.src));
  await image.decode().catch(() => {});
}

// Pictures further down load later, and get their title then.
for (const image of $$("img")) {
  if (image.complete && image.naturalWidth) letter(image);
  else image.addEventListener("load", () => letter(image), { once: true });
}

/* ---------- Booth ---------- */

const booth = $(".booth");
const video = $("video", booth);
const shutter = $(".shutter", booth);
const count = $(".count", booth);
const shots = $(".shots", booth);
const hint = $(".hint", booth);
const note = $(".note", booth);
const result = $(".result", booth);
const save = $(".save", booth);
const cameraButton = $(".camera", booth);
const status = $("[role=status]", booth);
const flash = $(".flash");
const SHOTS = 3;

let stream = null;
let own = null; // the visitor's strip
let prints = [];
let shot = 0;

shutter.hidden = hint.hidden = false;
if (navigator.mediaDevices?.getUserMedia) cameraButton.hidden = note.hidden = false;
flash.addEventListener("animationend", () => flash.classList.remove("on"));

function fire() {
  if (!calm.matches) flash.classList.add("on");
}

async function countdown() {
  for (const n of [3, 2, 1]) {
    count.textContent = n;
    count.classList.remove("tick");
    void count.offsetWidth; // restarts the animation
    count.classList.add("tick");
    await wait(650);
  }
  count.textContent = "";
}

function stopCamera() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
  video.hidden = true;
  delete booth.dataset.camera;
}

function discardStrip() {
  if (!own) return;
  URL.revokeObjectURL(own.src);
  own.remove();
  own = null;
}

async function startCamera() {
  cameraButton.disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 1280 } } });
    video.srcObject = stream;
    video.hidden = false;
    await video.play();
    discardStrip();
    $(".set", booth).replaceChildren(...$$(".set > :not(.new)", booth));
    booth.dataset.camera = "";
    result.hidden = true;
    cameraButton.hidden = true;
    hint.hidden = false;
    shutter.focus({ preventScroll: true });
  } catch {
    stopCamera();
    status.textContent = note.textContent = booth.dataset.denied;
    cameraButton.hidden = result.hidden = true;
  }
  cameraButton.disabled = false;
}

/** The middle of the picture, mirrored like the preview. */
function grab(width = 560, height = 420) {
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext("2d");
  const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
  const [w, h] = [video.videoWidth * scale, video.videoHeight * scale];
  pen.translate(canvas.width, 0);
  pen.scale(-1, 1);
  pen.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  return canvas;
}

/** A film strip like the one in the app. */
async function develop(frames) {
  const [width, edge, gap] = [720, 80, 22];
  const top = 40;
  const height = top + frames.length * (420 + gap) + 170;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d");
  pen.fillStyle = "#15120f";
  pen.fillRect(0, 0, width, height);
  pen.fillStyle = "#f4ead2";
  for (let y = 18; y < height - 20; y += 48) {
    for (const x of [22, width - 54]) {
      pen.beginPath();
      pen.roundRect(x, y, 32, 26, 7);
      pen.fill();
    }
  }
  frames.forEach((frame, i) => pen.drawImage(frame, edge, top + i * (420 + gap)));
  await document.fonts.load('72px "DM Serif Display"').catch(() => {});
  pen.textAlign = "center";
  pen.fillStyle = "#f6f3ee";
  pen.font = '72px "DM Serif Display", Georgia, serif';
  pen.fillText("Optibooth", width / 2, height - 92);
  pen.fillStyle = "#e8cfa0";
  pen.font = "30px Jost, sans-serif";
  pen.fillText(new Date().toLocaleDateString(document.documentElement.lang, { dateStyle: "long" }), width / 2, height - 42);
  return new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.92));
}

async function shootVisitor() {
  const frames = [];
  let portrait;
  for (let i = 0; i < SHOTS; i++) {
    shots.textContent = "●".repeat(i) + "○".repeat(SHOTS - i);
    await countdown();
    if (!stream) return; // the page went into the background
    frames.push(grab());
    if (i === SHOTS - 1) portrait = grab(1200, 800);
    fire();
    await wait(700);
  }
  stopCamera();
  hang(portrait);
  const file = await develop(frames);
  own = new Image();
  own.src = URL.createObjectURL(file);
  own.alt = status.textContent = booth.dataset.strip;
  own.className = "print new own";
  save.href = own.src;
  await own.decode().catch(() => {});
  $(".set", booth).append(own);
  result.hidden = false;
  save.focus({ preventScroll: true });
}

async function shootDemo() {
  // Loaded only now: visitors who never press the shutter do not pay for the pictures.
  if (!prints.length) prints = [...document.importNode($("template", booth).content, true).children];
  const slot = shot++ % prints.length;
  const print = prints[slot];
  const ready = letter(print);
  await countdown();
  await ready;
  fire();
  // Appending again puts the picture on top and restarts its animation.
  print.className = `print new s${slot}`;
  $(".set", booth).append(print);
  status.textContent = `${booth.dataset.done} ${print.alt}`;
}

shutter.addEventListener("click", async () => {
  shutter.disabled = true;
  hint.hidden = true;
  discardStrip();
  if (!stream) result.hidden = true;
  try {
    await (stream ? shootVisitor() : shootDemo());
  } finally {
    shots.textContent = count.textContent = "";
    shutter.disabled = false;
    if (!stream && result.hidden && navigator.mediaDevices?.getUserMedia && note.textContent !== booth.dataset.denied) cameraButton.hidden = false;
  }
});
cameraButton.addEventListener("click", startCamera);
$(".again", booth).addEventListener("click", startCamera);

// Nobody should be filmed by a page they no longer look at.
document.addEventListener("visibilitychange", () => {
  if (document.hidden && stream) {
    stopCamera();
    cameraButton.hidden = false;
  }
});

if (matchMedia("(hover: hover)").matches && !calm.matches) {
  const set = $(".set", booth);
  $(".hero").addEventListener("pointermove", (e) => {
    const box = booth.getBoundingClientRect();
    const [x, y] = [(e.clientX - box.left) / box.width - 0.5, (e.clientY - box.top) / box.height - 0.5];
    set.style.setProperty("--ry", `${Math.max(-1.2, Math.min(1.2, x)) * 9}deg`);
    set.style.setProperty("--rx", `${Math.max(-1, Math.min(1, y)) * -7}deg`);
  });
}

/* ---------- Story: the step on the reading line decides what the tablet shows ---------- */

const story = $(".story");
const steps = $$("li", story);
const narrow = matchMedia("(max-width: 56rem)");
let watcher;

function watchSteps() {
  watcher?.disconnect();
  const line = narrow.matches ? "-78% 0px -21% 0px" : "-50% 0px -49% 0px";
  watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) story.dataset.step = steps.indexOf(entry.target) + 1;
  }, { rootMargin: line });
  steps.forEach((step) => watcher.observe(step));
}
watchSteps();
narrow.addEventListener("change", watchSteps);

/* ---------- Occasions ---------- */

const events = $(".events");
const words = $$(".words button", events);
words.forEach((word, i) => {
  const choose = () => {
    events.dataset.event = i + 1;
    words.forEach((other) => other.setAttribute("aria-pressed", other === word));
  };
  word.addEventListener("click", choose);
  word.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && choose());
});

/* ---------- Frames: pictures and fonts load only when this part comes near ---------- */

const wall = $(".frames");
const easel = $(".easel", wall);
const title = $("input", wall);
let ownPhoto = "";
let typed = null; // the visitor's own title, for all frames
let suggested = {}; // frame -> title

/** Like the app: a title that is too long gets smaller. */
function write(text, words) {
  text.textContent = "caps" in text.dataset ? words.toLocaleUpperCase(language) : words;
  text.setAttribute("font-size", text.dataset.size);
  const width = text.getComputedTextLength();
  if (width > text.dataset.width) text.setAttribute("font-size", (text.dataset.size * text.dataset.width) / width);
}

function writeTitles() {
  for (const framed of $$(".framed", wall)) for (const text of $$("text:not([data-date])", framed)) write(text, titleOf(framed));
}

function titleOf({ dataset: { frame, occasion, who } }, not) {
  return typed ?? (suggested[frame] ??= makeTitle(occasion, who, not));
}

let turns = 0;
$(".dice", wall).addEventListener("click", (e) => {
  e.currentTarget.style.setProperty("--turn", `${++turns * 180}deg`);
  const before = title.value;
  typed = null;
  suggested = {};
  title.value = titleOf($(".framed", easel), before);
  writeTitles();
});

function dress(root = wall) {
  if (ownPhoto) for (const photo of $$(".photo", root)) photo.setAttribute("href", ownPhoto);
}

/** Puts the visitor's last picture into every frame. It stays in the browser like the strip. */
async function hang(canvas) {
  const old = ownPhoto;
  ownPhoto = URL.createObjectURL(await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 }));
  dress();
  $(".to-booth", wall).hidden = true;
  $(".save-frame", wall).hidden = false;
  if (old) URL.revokeObjectURL(old);
}

/** The photo fades in and its frame lands on it: two layers, so that the GPU moves the frame alone. */
function land(photo) {
  const frame = photo.cloneNode(true);
  $(".photo", frame).remove();
  $(".over", photo).remove();
  if (calm.matches) return easel.replaceChildren(photo, frame);
  photo.classList.add("arriving");
  frame.classList.add("landing");
  frame.addEventListener("animationend", () => {
    frame.classList.remove("landing");
    // Whatever lies below was chosen before.
    while (photo.previousSibling) photo.previousSibling.remove();
  }, { once: true });
  easel.append(photo, frame);
}

/** Calls back once, when the element is closer to the screen than the margin. */
function near(element, rootMargin, then) {
  new IntersectionObserver((entries, self) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    self.disconnect();
    then();
  }, { rootMargin }).observe(element);
}

near(wall, "100% 0px", () => {
  const content = document.importNode($("template", wall).content, true);
  dress(content);
  const picks = [...content.children];
  const choose = (pick) => {
    picks.forEach((other) => other.setAttribute("aria-pressed", other === pick));
    $("figcaption", wall).textContent = pick.getAttribute("aria-label");
    const framed = $("svg", pick);
    title.value = titleOf(framed);
    land(framed.cloneNode(true));
  };
  const strip = $(".picks", wall);
  picks.forEach((pick) => pick.addEventListener("click", () => {
    choose(pick);
    // On narrow screens the strip scrolls: a frame at the edge comes into view with its outline.
    const [box, all] = [pick.getBoundingClientRect(), strip.getBoundingClientRect()];
    strip.scrollBy({ left: box.left + box.width / 2 - all.left - all.width / 2, behavior: calm.matches ? "auto" : "smooth" });
  }));
  strip.append(content);
  for (const text of $$("[data-date]", wall)) write(text, dates[text.dataset.date]());
  writeTitles();

  title.value = titleOf($("svg", picks[0]));

  // At first only the photo; the frame follows when somebody can see it.
  const photo = $("svg", picks[0]).cloneNode(true);
  $(".over", photo).remove();
  easel.replaceChildren(photo);
  near(easel, "0px 0px -45% 0px", () => easel.children.length === 1 && choose(picks[0]));
});
$(".naming", wall).hidden = false;
title.addEventListener("input", () => {
  typed = title.value;
  writeTitles();
});
title.addEventListener("keydown", (e) => e.key === "Enter" && title.blur());

function drawText(pen, text) {
  const value = (name) => text.getAttribute(name);
  drawLine(pen, {
    font: value("font-family"), size: Number(value("font-size")), color: value("fill"), x: Number(value("x")), y: Number(value("y")),
    anchor: value("text-anchor"), tracking: parseFloat(value("letter-spacing") ?? 0), rotate: parseFloat(value("transform")?.slice(7) ?? 0),
    glow: text.hasAttribute("filter"),
  }, text.textContent);
}

/** Draws the chosen frame with photo and texts: browsers cannot save a part of the page as a picture. */
async function paint() {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [1800, 1200];
  const pen = canvas.getContext("2d");
  const photo = $$(".photo", easel).at(-1);
  const over = $$(".over", easel).at(-1);
  const [x, y, w, h] = ["x", "y", "width", "height"].map((name) => Number(photo.getAttribute(name)));
  const [picture, frame] = await Promise.all([photo, $("image", over)].map((image) => decoded(image.getAttribute("href"))));
  const scale = Math.max(w / picture.naturalWidth, h / picture.naturalHeight);
  const [sw, sh] = [w / scale, h / scale];
  pen.drawImage(picture, (picture.naturalWidth - sw) / 2, (picture.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
  pen.drawImage(frame, 0, 0, 1800, 1200);
  for (const text of $$("text", over)) drawText(pen, text);
  return new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.92));
}

$(".save-frame", wall).addEventListener("click", async () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await paint());
  link.download = "optibooth.jpg";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
});
if (navigator.mediaDevices?.getUserMedia) $(".to-booth", wall).hidden = false;

// The widths are right only with the fonts.
document.fonts.addEventListener("loadingdone", writeTitles);

/* ---------- Download: an APK is of no use on other devices, there the buttons lead to the instructions,
   and a QR code brings the tablet to them ---------- */

if (!/Android/i.test(navigator.userAgent)) {
  for (const button of $$(".get")) button.href = "#start";
  $(".scan").hidden = false;
}

/* ---------- Loose prints: a mouse pushes them around, a tap shows one large, fingers only scroll ---------- */

const spread = $(".spread");
let top = 1;

if (!calm.matches) {
  spread.classList.add("waiting");
  near(spread, "0px 0px -25% 0px", () => spread.classList.replace("waiting", "falling"));
}

let layBack = null; // puts the large print back on the pile
let mouse = false;
spread.addEventListener("pointerdown", (e) => { mouse = e.pointerType === "mouse"; }, true);
// Also a tap beside the print. The listener sits on the section: Safari on iOS reports no taps on the page itself.
$(".table").addEventListener("click", () => layBack?.());
new ResizeObserver(() => layBack?.()).observe(spread);

for (const print of $$("img", spread)) {
  let [x, y, vx, vy, last, slide] = [0, 0, 0, 0, null, 0];

  const move = (dx, dy) => {
    // At least the middle of a print stays on the table.
    const [cx, cy] = [print.offsetLeft + print.offsetWidth / 2, print.offsetTop + print.offsetHeight / 2];
    x = Math.max(-cx, Math.min(spread.clientWidth - cx, x + dx));
    y = Math.max(-cy, Math.min(spread.clientHeight - cy, y + dy));
    place(x, y);
  };

  const place = (left, up) => {
    print.style.setProperty("--x", `${left}px`);
    print.style.setProperty("--y", `${up}px`);
  };

  print.addEventListener("click", (e) => {
    if (mouse) return;
    e.stopPropagation();
    const wasOpen = print.classList.contains("open");
    layBack?.();
    if (wasOpen) return;
    cancelAnimationFrame(slide);
    const [w, h, room] = [print.offsetWidth, print.offsetHeight, spread.getBoundingClientRect()];
    const zoom = Math.min((room.width - 32) / w, 704 / w, (Math.min(innerHeight * 0.8, room.height) - 32) / h);
    // In the middle of what is visible of the table, but not beyond its edge.
    const edge = (h * zoom) / 2 + 16;
    const middle = Math.max(edge, Math.min(room.height - edge, innerHeight / 2 - room.top));
    spread.classList.add("viewing");
    print.classList.add("open");
    print.style.zIndex = ++top;
    print.style.setProperty("--zoom", zoom);
    place(room.width / 2 - print.offsetLeft - w / 2, middle - print.offsetTop - h / 2);
    layBack = () => {
      layBack = null;
      print.classList.remove("open");
      place(x, y);
    };
  });

  print.addEventListener("pointerdown", (e) => {
    if (!mouse || e.button) return;
    layBack?.();
    spread.classList.remove("viewing");
    cancelAnimationFrame(slide);
    print.setPointerCapture(e.pointerId);
    print.classList.add("held");
    print.style.zIndex = ++top;
    last = e;
    vx = vy = 0;
  });
  print.addEventListener("pointermove", (e) => {
    if (!last) return;
    const [dx, dy] = [e.clientX - last.clientX, e.clientY - last.clientY];
    vx = vx * 0.6 + dx * 0.4;
    vy = vy * 0.6 + dy * 0.4;
    last = e;
    move(dx, dy);
  });
  const drop = () => {
    if (!last) return;
    last = null;
    print.classList.remove("held");
    if (calm.matches) return;
    const glide = () => {
      vx *= 0.93;
      vy *= 0.93;
      move(vx, vy);
      if (Math.hypot(vx, vy) > 0.3) slide = requestAnimationFrame(glide);
    };
    glide();
  };
  print.addEventListener("pointerup", drop);
  print.addEventListener("pointercancel", drop);
}
