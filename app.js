"use strict";

(async () => {
  const id = name => document.getElementById(name);
  const object = id("object");
  const help = id("rules-dialog");
  const menu = id("menu");
  const levels = SygnisLevels;
  const rules = SygnisRules;
  const render = SygnisRender;
  const scene = await render.create(object);
  const touch = matchMedia("(pointer: coarse)");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const mountNames = ["снизу", "справа", "сверху", "слева"];
  const audio = {break: new Audio("assets/break.wav"), solved: new Audio("assets/solved.wav")};
  let index = 0;
  let level = levels[index];
  let state = rules.initial(level);
  let result = rules.evaluate(level,state);
  let orientation = render.initial();
  let zoom = 1;
  let zoomTarget = 1;
  let velocity = null;
  let lastFrameTime = null;
  let amount = 0;
  let hinge = null;
  let mountPosition = 0;
  let mountTravel = null;
  let flip = null;
  let light = null;
  let ui = 1;
  let hover = null;
  let face = "front";
  let gesture = null;
  let right = null;
  let mouse = null;
  let mountPreview = null;
  let railSettle = null;
  let activeSlot = null;
  let lastMirrorTap = {slot:-1, time:-Infinity};
  let history = [];
  let page = "help";
  let schemeIndex = 0;
  let frame = 0;
  let previousError = "";
  let message = initialMessage();

  function initialMessage() {
    if (level.mount) return "Рисуйте от C4. Перетащите золотую ручку к нужному краю; клик раскрывает створку.";
    if (level.hinge) return "Рисуйте от A3. Зеркало: золотые клетки. Створка: золотая ручка.";
    return touch.matches ? "Ведите свет от белой точки. Кнопка ↻ переключает вращение." : "ЛКМ: ведите свет от белой точки. ПКМ: вращайте куб.";
  }

  const helpText = [
    [
      "ЛКМ от источника или белой точки: вести свет.",
      "Наводите на соседние клетки, поворачивайте сразу.",
      "Свет плавно догоняет уже выбранный путь.",
      "Возврат в предыдущую клетку стирает шаг.",
      "ЛКМ по зеркалу: перенос; бросок за куб — в запас.",
      "ПКМ: повернуть зеркало / или " + String.fromCharCode(92) + ".",
      "ПКМ с движением: вращать куб.",
      "Space: показать противоположную грань.",
      "Колесо: приблизить или отдалить куб.",
      "",
      "Рисуйте на ПЕРЕД, ПРАВО и ВЕРХ.",
      "Обратная грань синхронно отражает свет.",
      "Локальное зеркало меняет только свою сторону.",
      "",
      "Круг — источник    Ромб — печать",
      "Стрелка — выход    Крест — запрет",
      "Сплошная линия — свет    Пунктир — отражение",
      "",
      "Нужны печать и выход на каждой грани.",
    ].join("\n"),
    [
      "МОСТИК",
      "",
      "Рисуйте ЛКМ только на передней грани от A3.",
      "На задней грани появляется отражённая копия.",
      "Ей нужны печать A2 и выход A1.",
      "",
      "Одно зеркало можно поставить в B3 или C3.",
      "ПКМ по зеркалу меняет диагональ.",
      "Зеркало изменяет только передний путь.",
      "",
      "Золотая ручка внизу передней грани",
      "открывает или закрывает створку.",
      "Вход: ПЕРЕД B4 → СТВОРКА B1.",
      "Открытый мостик: СТВОРКА A1 → ПЛОЩАДКА D1.",
      "Зелёные контакты соединены, красные разомкнуты.",
      "",
      "Нужны оба выхода одновременно.",
      "ПКМ с движением: вращение. Колесо: масштаб.",
      "Space: другая сторона пары. Отмена: вернуть ход.",
    ].join("\n"),
    [
      "КАРЕТКА",
      "Рисуйте ЛКМ на передней грани от C4.",
      "Задняя копия: источник B4, печать C1, выход D1.",
      "Одно зеркало: гнёзда C3 и C2. ПКМ меняет диагональ.",
      "Золотая ручка движется по направляющей.",
      "Короткий клик раскрывает или складывает створку.",
      "Потяните ручку к другому краю и отпустите.",
      "Контур показывает будущее положение створки.",
      "Перенос сохраняет раскрытие, руну и зеркало.",
      "Esc или отпускание вне направляющей: отмена.",
      "Вход в B1 створки зависит от крепления.",
      "Снизу: B4 ↓. Справа: D3 →.",
      "Сверху: C1 ↑. Слева: A2 ←.",
      "Соединение с площадкой: справа и раскрыто.",
      "СТВОРКА A1 влево → ПЛОЩАДКА D1.",
      "Зелёный контакт соединён, красный разомкнут.",
      "Нужны оба выхода и задняя печать одновременно.",
      "ПКМ с движением: вращение. Колесо: масштаб.",
      "Space: другая сторона пары. Отмена: вернуть ход.",
    ].join("\n"),
  ];

  const dragDistance = (a,b) => Math.hypot(a.x - b.x, a.y - b.y);
  const pos = event => ({x:event.clientX, y:event.clientY});
  const current = () => gesture?.draft ?? state;
  const pairFor = name => Math.max(0,level.pairs.findIndex(pair => pair.includes(name)));
  const panelTitle = name => level.panels[name].name.toUpperCase();
  const schemeFaces = () => level.hinge ? ["front","back","flap","landing"] : level.pairs.flat();
  const statusOf = trace => {
    if (trace.complete) return "Путь завершён";
    if (trace.error) return {forbidden:"Луч попал в запрет", edge:"Луч вышел за край", loop:"Луч пересёк свой путь",
      gap:"Разомкнутый контакт"}[trace.error.kind];
    if (trace.nodes.length < 2) return "Начните от источника";
    if (trace.remaining.length) return "Проведите луч через печать";
    return "Доведите луч до выхода";
  };
  const button = (node, handler) => id(node).addEventListener("click",handler);

  function sound(name) {
    audio[name].volume = name === "solved" ? .40 : .16;
    audio[name].currentTime = 0;
    void audio[name].play().catch(() => {});
  }

  function display(text = message) {
    if (id("feedback").textContent !== text) id("feedback").textContent = text;
  }

  function cellHover(point) {
    const target = document.elementFromPoint(point.x,point.y);
    return target && object.contains(target) ? scene.hit(point.x,point.y) : null;
  }

  function setMessage(text) {
    message = text;
    draw();
  }

  function draw() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function animateTransition(now, transition, period) {
    transition.start ??= now;
    return Math.max(0, Math.min(1, (now - transition.start) / period));
  }

  function advanceRotation(now) {
    const dt = lastFrameTime === null ? 1 / 60 : Math.max(0,Math.min(.05,(now - lastFrameTime) / 1000));
    lastFrameTime = now;
    if (right?.moved) {
      orientation = render.followGrab(orientation,right.target,dt);
      if (right.released) {
        velocity = right.releaseVelocity;
        right = null;
      }
    } else if (velocity) {
      ({orientation, velocity} = render.advanceSpin(orientation,velocity,dt));
    }
    let nextZoom = zoom;
    if (zoom !== zoomTarget) {
      nextZoom = motion.matches ? zoomTarget : zoomTarget + (zoom - zoomTarget) * Math.pow(.5,dt / .035);
      if (Math.abs(nextZoom - zoomTarget) < .0001) nextZoom = zoomTarget;
    }
    if (right?.grab && mouse && (nextZoom !== zoom || (level.hinge && right.moved))) {
      right.grab = scene.rebaseGrab(right.grab,mouse.x,mouse.y,orientation,nextZoom);
    }
    zoom = nextZoom;
  }

  function paint(now) {
    frame = 0;
    advanceRotation(now);
    if (flip) {
      const t = animateTransition(now,flip,250);
      orientation = render.blend(flip.from,flip.to,render.smooth(t));
      if (t >= 1) flip = null;
    }
    if (hinge) {
      const t = animateTransition(now,hinge,300);
      amount = hinge.from + (hinge.to - hinge.from) * render.smooth(t);
      if (t >= 1) hinge = null;
    }
    if (mountTravel) {
      const t = animateTransition(now,mountTravel,mountTravel.duration);
      mountPosition = mountTravel.from + (mountTravel.to - mountTravel.from) * render.smooth(t);
      if (t >= 1) {
        mountPosition = state.mount;
        mountTravel = null;
      }
    }
    if (light) {
      const t = animateTransition(now, light, 80);
      light.extent = light.from + (light.to - light.from) * render.smooth(t);
      if (t >= 1) light = null;
    }

    if (railSettle) {
      const progress = animateTransition(now,railSettle,120);
      railSettle.fraction = render.smooth(progress);
      if (progress >= 1 && !mountTravel) railSettle = null;
    }
    result = rules.evaluate(level,current());
    const showHover = !help.open && !menu.open && !right?.moved;
    const mechanismMoving = Boolean(hinge || mountTravel);
    const movingMirrors = scene.draw(level,current(),result,{ui,orientation,zoom,amount,mountPosition,mechanismMoving,
      hover:showHover ? hover : null, mountPreview, railSettle, dragging:gesture?.kind === "mirror" ? gesture : null,
      selectedMirror:activeSlot, light, now, reduced:motion.matches});
    const detail = level.mount ? " · крепление " + mountNames[state.mount] + " · " + (state.open ? "раскрыта" : "сложена") : "";
    const title = level.title + detail;
    if (id("level-title").textContent !== title) id("level-title").textContent = title;
    const hint = level.hinge && !state.won && current().paths[0].length > 1 && !gesture?.kind?.includes("hinge") ?
      result.traces.map(statusOf).join(" · ") : message;
    display(hint);
    id("undo").disabled = !!gesture || !history.length;
    id("seal").disabled = !result.complete || state.won || !!gesture || mechanismMoving;
    id("seal").textContent = state.won ? "Куб запечатан" : "Запечатать куб";
    id("game").dataset.level = level.id;
    id("game").dataset.solved = result.traces.filter(trace => trace.complete).length;
    id("game").dataset.open = state.open;
    id("game").dataset.mount = state.mount;
    for (let slot = 0; slot < 2; slot++) {
      const item = state.mirrors[slot];
      const element = id("mirror-" + slot);
      element.hidden = !item;
      element.disabled = state.won;
      if (!item) continue;
      const diagonal = gesture?.kind === "mirror" && gesture.slot === slot ? gesture.diagonal : item.diagonal;
      element.textContent = diagonal + "  " + (slot + 1);
      element.classList.toggle("placed",!!item.panel);
      element.setAttribute("aria-pressed",String(activeSlot === slot));
      element.title = item.panel && "Зеркало " + (slot + 1) + " · " + panelTitle(item.panel) + " " + item.cell
        || "Перетащите зеркало " + (slot + 1) + " на куб";
    }

    const returning = gesture?.kind === "mirror" && gesture.moved && !hover && mouse;
    const returnLabel = id("return-label");
    returnLabel.hidden = !returning;
    if (returning) {
      returnLabel.style.left = Math.max(0, Math.min(innerWidth - 180 * ui, mouse.x + 15 * ui)) + "px";
      returnLabel.style.top = mouse.y + 15 * ui + "px";
    }
    const errorNow = result.traces.find(trace => trace.start === face)?.error?.kind ?? "";
    if (errorNow && errorNow !== previousError) sound("break");
    previousError = errorNow;
    if (right?.moved || velocity || zoom !== zoomTarget || flip || hinge || mountTravel || light || railSettle || movingMirrors) draw();
  }

  function layout() {
    ui = Math.max(.25, touch.matches ? Math.min((innerWidth - 12) / 560,innerHeight / 720,1) :
      Math.min(innerWidth / 1280, innerHeight / 720));
    const helpWidth = Math.min(innerWidth - 8, 640 * ui);
    const helpScale = Math.min(helpWidth / 640, (innerHeight - 8) / 660);
    document.documentElement.style.setProperty("--u", ui + "px");
    document.documentElement.style.setProperty("--help-u", helpScale + "px");
    draw();
  }

  function commit(candidate, text) {
    history.push(state);
    state = candidate;
    setMessage(text);
  }

  function switchLevel(next) {
    cancel();
    index = next;
    level = levels[index];
    state = rules.initial(level);
    orientation = render.initial();
    zoom = zoomTarget = 1;
    amount = 0;
    mountPosition = 0;
    mountTravel = null;
    scene.resetMirrors();
    hinge = null;
    light = null;
    history = [];
    face = "front";
    setMessage(initialMessage());
  }

  function setHinge(open) {
    velocity = null;
    railSettle = null;
    const target = Number(open);
    hinge = amount === target ? null : {from:amount, to:target};
  }

  function setMount(side, grip) {
    const offset = (side - mountPosition + 6) % 4 - 2;
    const to = mountPosition + offset;
    mountTravel = Math.abs(offset) < .00001 ? null
      : {from:mountPosition, to, duration:300 + 80 * Math.abs(offset)};
    if (!mountTravel) mountPosition = side;
    railSettle = grip ? {from:grip, fraction:0} : null;
  }

  function undo() {
    if (!history.length || gesture) return;
    const before = state;
    state = history.pop();
    if (before.open !== state.open) setHinge(state.open);
    if (before.mount !== state.mount) setMount(state.mount);
    activeSlot = null;
    setMessage("Последний жест отменён");
  }

  function cancel() {
    gesture = null;
    right = null;
    velocity = null;
    zoomTarget = zoom;
    railSettle = null;
    flip = null;
    light = null;
    hover = null;
    mountPreview = null;
    activeSlot = null;
    draw();
  }

  function seal() {
    if (gesture || hinge || mountTravel || state.won || !rules.evaluate(level,state).complete) return;
    commit({...state, won:true}, level.hinge ? level.title + ": оба пути завершены!" : "Куб запечатан. Все шесть рун верны.");
    sound("solved");
  }

  function jumpToOtherSide() {
    if (gesture || right || flip) return;
    velocity = null;
    zoomTarget = zoom;
    const pointed = mouse && cellHover(mouse);
    const active = render.sectionName(pointed?.panel ?? scene.mostVisible());
    const other = render.opposite[active];
    hover = null;
    face = other;
    const to = render.lookAt(other);
    if (motion.matches) orientation = to;
    else flip = {from:orientation,to,start:performance.now()};
    draw();
  }

  function openMenu() {
    if (menu.open) return;
    const names = level.pairs[pairFor(face)].map(panelTitle);
    id("clear").textContent = names.join(" / ") + "\nОчистить пару";
    cancel();
    id("menu-button").setAttribute("aria-expanded","true");
    menu.showModal();
    id("menu-close").focus({preventScroll:true});
  }

  function textForMark(panel,name,cell) {
    if (cell === panel.source) return "ИСТОЧНИК";
    if (panel.seals.includes(cell)) return "ПЕЧАТЬ";
    if (cell === panel.exit) return "ВЫХОД";
    if (panel.forbidden.includes(cell)) return "ЗАПРЕТ";
    if (name === "front" && level.sockets?.includes(cell)) return "ЗЕРКАЛО";
    const joint = result.joints.find(item => item.from === name && item.cell === cell);
    if (!joint) return "";
    const [dx,dy] = joint.out;
    const ar = dx ? dx > 0 ? "→" : "←" : dy > 0 ? "↓" : "↑";
    return ar + " " + {front:"ПЕР",flap:"СТВ",landing:"ПЛ"}[joint.to] + " " + joint.end + " " + (joint.open ? "+" : "×");
  }

  function paintHelp() {
    id("help-page").hidden = page !== "help";
    id("scheme-page").hidden = page !== "scheme";
    id("scheme-tab").setAttribute("aria-pressed",String(page === "scheme"));
    id("help-tab").setAttribute("aria-pressed",String(page === "help"));
    if (page === "help") {
      id("rules-title").textContent = "КАК ИГРАТЬ";
      id("help-text").textContent = helpText[index] + (touch.matches ?
        "\n\n↻ включает вращение. ↔ переворачивает куб. Два касания по зеркалу в панели меняют диагональ." : "");
      id("help-text").style.fontSize = level.hinge ? "calc(16 * var(--unit))" : "";
      return;
    }
    result = rules.evaluate(level,state);
    const names = schemeFaces();
    const name = names[schemeIndex];
    const panel = level.panels[name];
    const trace = result.traces.find(item => item.start === name) ?? result.traces[0];
    id("rules-title").textContent = "СХЕМА · " + panelTitle(name) + "  (" + (schemeIndex + 1) + "/" + names.length + ")";
    id("scheme-mode").textContent = level.mount ? panelTitle(name) + " · крепление " + mountNames[state.mount]
      + " · " + (state.open ? "раскрыта" : "сложена")
      : name === "flap" || name === "landing" ? "Продолжение переднего пути · " + panelTitle(name)
      : (trace.reflected ? "Отражённая копия" : "Исходная руна") + " · пара: " + panelTitle(render.opposite[name]);
    id("scheme-status").textContent = statusOf(trace);
    id("scheme-cells").replaceChildren(...rules.cells.map(cell => {
      const item = document.createElement("div");
      item.className = "scheme-cell";
      item.style.backgroundColor = "rgb(" + render.rgba(render.panelColor(level,result,name,cell)).join(" ") + ")";
      item.textContent = cell;
      const sign = document.createElement("span");
      sign.className = "scheme-sign";
      sign.textContent = textForMark(panel,name,cell);
      item.append(sign);
      const mirror = state.mirrors.find(m => m.panel === name && m.cell === cell);
      if (mirror) {
        const glyph = document.createElement("span");
        glyph.className = "scheme-mirror";
        glyph.textContent = mirror.diagonal;
        item.append(glyph);
      }
      return item;
    }));
    const nodes = [];
    const size = 370;
    for (let i=1;i<trace.nodes.length;i++) {
      const a = trace.nodes[i-1], b = trace.nodes[i];
      if (a.panel !== name || b.panel !== name) continue;
      const [x,y] = rules.xy(a.cell), [xx,yy] = rules.xy(b.cell);
      const line = document.createElement("div");
      line.className = "scheme-line";
      line.style.left = (44 + x * 94) * 100 / size + "%";
      line.style.top = (44 + y * 94) * 100 / size + "%";
      line.style.width = "calc(94 * var(--unit))";
      line.style.transform = "rotate(" + Math.atan2(yy-y,xx-x) + "rad)";
      line.style.background = "rgb(" + render.rgba(trace.error ? render.colors.error : render.colors.route).join(" ") + ")";
      nodes.push(line);
    }
    id("scheme-lines").replaceChildren(...nodes);
  }

  function nextScheme(offset) {
    schemeIndex = (schemeIndex + offset + schemeFaces().length) % schemeFaces().length;
    paintHelp();
  }

  function startStroke(event, hit, pair) {
    const draft = rules.clone(state);
    if (state.paths[pair][0] === hit.cell) draft.paths[pair] = [hit.cell];
    gesture = {kind:"stroke", pointer:event.pointerId, panel:hit.panel, pair, draft};
    object.setPointerCapture(event.pointerId);
    setMessage("Отпустите ЛКМ, чтобы закончить штрих");
  }

  function finishStroke(candidate) {
    if (state.paths[candidate.pair].join() !== candidate.draft.paths[candidate.pair].join()) {
      commit(candidate.draft,"Штрих сохранён. Отмена вернёт его целиком.");
    }
  }

  function continueStroke(event, hit) {
    if (hit?.panel !== gesture.panel) {
      const previous = gesture;
      gesture = null;
      finishStroke(previous);
      draw();
      return;
    }
    const path = gesture.draft.paths[gesture.pair];
    const next = rules.extend(path,hit.cell);
    if (next === path) return;
    gesture.draft.paths[gesture.pair] = next;
    const to = next.length - 1;
    if (!motion.matches && to > path.length - 1) {
      const from = Math.min(to,light?.pair === gesture.pair ? light.extent : path.length - 1);
      light = {pair:gesture.pair, from,to,extent:from,start:performance.now()};
    } else light = null;
    draw();
  }

  function locatedMirror(hit, tight = true) {
    if (!hit) return -1;
    return state.mirrors.findIndex(m => {
      if (m.panel !== hit.panel || m.cell !== hit.cell) return false;
      if (!tight) return true;
      const [x,y] = hit.local;
      return Math.hypot(x,y) < .36 && Math.abs(x + (m.diagonal === "/" ? y : -y)) < .16;
    });
  }

  function startMirror(event,slot) {
    if (state.won || event.button !== 0 || gesture || right || hinge || mountTravel) return;
    mouse = pos(event);
    velocity = null;
    zoomTarget = zoom;
    gesture = {kind:"mirror",pointer:event.pointerId,start:mouse,slot,moved:false,diagonal:state.mirrors[slot].diagonal,target:null};
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function turnMirror(slot) {
    if (!state.mirrors[slot] || state.won) return;
    const candidate = rules.clone(state);
    const mirror = candidate.mirrors[slot];
    mirror.diagonal = mirror.diagonal === "/" ? String.fromCharCode(92) : "/";
    commit(candidate,"Зеркало повернуто");
  }

  function placeMirror(slot, hit, diagonal = state.mirrors[slot].diagonal) {
    if (hit && !rules.canPlace(level,state,slot,hit.panel,hit.cell)) {
      setMessage("Перенос отменён: выберите свободную клетку, кроме источника");
      return;
    }
    const candidate = rules.clone(state);
    const mirror = candidate.mirrors[slot];
    const next = {panel:hit?.panel ?? null, cell:hit?.cell ?? null, diagonal};
    activeSlot = null;
    if (mirror.panel !== next.panel || mirror.cell !== next.cell || mirror.diagonal !== diagonal) {
      candidate.mirrors[slot] = next;
      commit(candidate,hit ? "Зеркало размещено" : "Зеркало возвращено в запас");
    } else draw();
  }

  function tapMirror(slot,touchInput) {
    const now = performance.now();
    if (touchInput && slot === lastMirrorTap.slot && now - lastMirrorTap.time < 420) {
      activeSlot = slot;
      lastMirrorTap.time = -Infinity;
      turnMirror(slot);
      return;
    }
    lastMirrorTap = {slot,time:now};
    activeSlot = activeSlot === slot ? null : slot;
    setMessage(activeSlot === null ? initialMessage() : "Перенесите зеркало на клетку или обратно в запас");
  }

  function startRotation(event, hit) {
    const cursor = pos(event);
    velocity = null;
    right = {pointer:event.pointerId, start:cursor, last:cursor, moved:false, released:false,
      mirror:locatedMirror(hit), target:orientation, samples:[{at:performance.now(), pose:orientation}],
      grab:hit ? scene.beginGrab(cursor.x,cursor.y,orientation,hit) : null};
    flip = null;
    object.setPointerCapture(event.pointerId);
  }

  object.addEventListener("pointerdown",event => {
    const cursor = pos(event);
    mouse = cursor;
    const hit = scene.hit(cursor.x,cursor.y);
    hover = hit;
    if (hit) face = hit.panel;
    if (event.button === 2) {
      event.preventDefault();
      if (gesture?.kind === "mirror") {
        gesture.diagonal = gesture.diagonal === "/" ? String.fromCharCode(92) : "/";
        draw();
      } else if (!gesture) startRotation(event,hit);
      return;
    }
    if (event.button !== 0 || gesture || right) return;
    event.preventDefault();
    if (hinge || mountTravel) return;
    velocity = null;
    zoomTarget = zoom;
    railSettle = null;
    const touchInput = event.pointerType === "touch";
    if (!state.won && !hinge && scene.hingeHit(cursor.x,cursor.y)) {
      gesture = {kind:"hinge",pointer:event.pointerId,start:cursor,moved:false};
      object.setPointerCapture(event.pointerId);
      setMessage(level.mount ? "Клик: раскрытие · потяните ручку: перенос" : "Золотая ручка створки");
    } else if (!state.won && activeSlot !== null && hit) {
      placeMirror(activeSlot,hit);
    } else if (touchInput && (id("touch-rotate").getAttribute("aria-pressed") === "true" || !hit)) {
      startRotation(event,hit);
    } else if (!state.won && !flip && hit) {
      const mirror = locatedMirror(hit);
      const pair = level.pairs.findIndex(item => item[0] === hit.panel);
      const path = state.paths[pair];
      const end = path?.at(-1) === hit.cell;
      if (mirror >= 0 && (!end || event.shiftKey)) {
        startMirror(event,mirror);
      } else if (path && (hit.cell === path[0] || end)) {
        startStroke(event,hit,pair);
      } else {
        setMessage(path ? "Начните от источника или белой точки на конце руны" : "Это отражение. Рисуйте на противоположной грани.");
      }
    }
    draw();
  });

  function moveRotation(cursor) {
    if (!right.moved) {
      if (dragDistance(cursor,right.start) <= 6) return;
      right.moved = true;
      lastFrameTime = performance.now() - 1000 / 60;
    }
    if (right.grab) {
      right.target = scene.grabTarget(right.grab,cursor.x,cursor.y);
    } else {
      const dx = cursor.x - right.last.x, dy = cursor.y - right.last.y;
      const yaw = render.axisAngle([0,1,0],-dx * .009);
      const pitch = render.axisAngle([1,0,0],-dy * .009);
      right.target = render.compose(yaw,render.compose(pitch,right.target));
    }
    right.last = cursor;
    const at = performance.now();
    const samples = right.samples;
    samples.push({at, pose:right.target});
    while (samples.length > 2 && samples[1].at <= at - 90) samples.shift();
  }

  function releaseSpin(grip, at) {
    const first = grip.samples[0];
    const last = grip.samples.at(-1);
    const idle = at - last.at;
    if (first === last || idle >= 110) return null;
    const seconds = Math.max(.028, Math.min(.13, (last.at - first.at) / 1000));
    const spin = render.capturedSpin(first.pose,last.pose,seconds);
    return spin?.map(component => component * (1 - idle / 110)) ?? null;
  }

  window.addEventListener("pointermove",event => {
    mouse = pos(event);
    const hit = cellHover(mouse);
    if (right?.pointer === event.pointerId && !right.released) {
      moveRotation(mouse);
    } else if (gesture?.pointer === event.pointerId) {
      if (gesture.kind === "stroke") continueStroke(event,hit);
      else if (gesture.kind === "mirror") {
        if (dragDistance(mouse,gesture.start) > 6) gesture.moved = true;
        if (gesture.moved) gesture.target = hit;
      } else if (gesture.kind === "hinge" && level.mount) {
        if (dragDistance(mouse,gesture.start) > 6) gesture.moved = true;
        if (gesture.moved) {
          mountPreview = scene.mountAt(mouse.x,mouse.y,state.mount);
          setMessage(mountPreview?.valid ? "Отпустите: крепление " + mountNames[mountPreview.side] + " · Esc: отмена" :
            "Вне направляющей: перенос будет отменён");
        }
      }
    } else if (event.pointerType === "mouse" && hit && !menu.open && !help.open) {
      face = hit.panel;
    }
    const changed = hover?.panel !== hit?.panel || hover?.cell !== hit?.cell;
    hover = hit;
    if (changed || right?.moved || gesture?.kind === "mirror") draw();
  });

  window.addEventListener("pointerup",event => {
    const cursor = pos(event);
    if (right?.pointer === event.pointerId && (event.button === 2 || event.pointerType === "touch")) {
      const grip = right;
      if (cursor.x !== grip.last.x || cursor.y !== grip.last.y) moveRotation(cursor);
      if (grip.moved) {
        grip.releaseVelocity = releaseSpin(grip,performance.now());
        grip.released = true;
      } else {
        right = null;
        if (grip.mirror >= 0 && locatedMirror(cellHover(cursor)) === grip.mirror) turnMirror(grip.mirror);
      }
      draw();
      return;
    }
    if (gesture?.pointer !== event.pointerId || event.button !== 0) return;
    const previous = gesture;
    gesture = null;
    if (previous.kind === "stroke") finishStroke(previous);
    if (previous.kind === "mirror") {
      if (previous.moved) placeMirror(previous.slot,cellHover(cursor),previous.diagonal);
      else tapMirror(previous.slot,event.pointerType === "touch");
    }
    if (previous.kind === "hinge") {
      if (!previous.moved && scene.hingeHit(cursor.x,cursor.y)) {
        const open = !state.open;
        setHinge(open);
        commit({...state,open},open ? "Створка раскрыта" : "Створка сложена");
      } else if (previous.moved && mountPreview?.valid) {
        setMount(mountPreview.side,mountPreview.point);
        if (state.mount !== mountPreview.side) {
          commit({...state,mount:mountPreview.side},"Крепление " + mountNames[mountPreview.side]);
        }
      } else if (previous.moved && !mountPreview?.valid) {
        setMessage("Перенос отменён: отпустите ручку на направляющей");
      }
      mountPreview = null;
    }
    draw();
  });

  window.addEventListener("pointercancel",cancel);
  window.addEventListener("blur",cancel);
  object.addEventListener("contextmenu",event => event.preventDefault());
  object.addEventListener("wheel",event => {
    if (gesture || flip || hinge) return;
    event.preventDefault();
    if (right) right.mirror = -1;
    const steps = Math.max(-4,Math.min(4,-event.deltaY/120));
    zoomTarget = Math.max(.7,Math.min(scene.maxZoom(),zoomTarget * Math.pow(1.12,steps)));
    draw();
  },{passive:false});

  for (let slot=0;slot<2;slot++) {
    const node = id("mirror-" + slot);
    node.addEventListener("pointerdown",event => startMirror(event,slot));
    node.addEventListener("contextmenu",event => {event.preventDefault(); turnMirror(slot);});
    node.addEventListener("click",event => {if (event.detail === 0) tapMirror(slot,false);});
  }
  button("menu-button",openMenu);
  button("menu-close",()=>menu.close());
  menu.addEventListener("close",()=>id("menu-button").setAttribute("aria-expanded","false"));
  menu.addEventListener("click",event=> {
    if (event.target !== menu) return;
    const box = menu.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) menu.close();
  });
  document.querySelectorAll(".level-select").forEach(item=>item.addEventListener("click",()=>{
    menu.close();
    switchLevel(Number(item.dataset.level));
  }));
  button("reset",()=>{menu.close();switchLevel(index);});
  button("zoom-reset",()=>{menu.close();zoom=zoomTarget=1;draw();});
  button("clear",()=>{
    menu.close();
    const pair = pairFor(face);
    const draft=rules.clone(state);
    draft.paths[pair]=[draft.paths[pair][0]];
    draft.won=false;
    commit(draft,"Пара очищена");
  });
  button("undo",undo);
  button("seal",seal);
  button("help",()=>{
    page="help";
    schemeIndex = Math.max(0,schemeFaces().indexOf(face));
    cancel();
    paintHelp();
    help.showModal();
    id("close-help").focus({preventScroll:true});
    draw();
  });
  button("close-help",()=>help.close());
  help.addEventListener("close",draw);
  button("help-tab",()=>{page="help";paintHelp();});
  button("scheme-tab",()=>{page="scheme";paintHelp();});
  button("scheme-prev",()=>nextScheme(-1));
  button("scheme-next",()=>nextScheme(1));
  help.addEventListener("wheel",event=>{
    if (page !== "scheme") return;
    event.preventDefault();
    nextScheme(event.deltaY > 0 ? 1 : -1);
  },{passive:false});
  button("touch-rotate",()=>{
    const item=id("touch-rotate");
    item.setAttribute("aria-pressed",String(item.getAttribute("aria-pressed")==="false"));
  });
  button("touch-flip",jumpToOtherSide);
  window.addEventListener("keydown",event=>{
    if (event.code === "Escape" || event.code === "KeyQ") {
      if (help.open) help.close();
      else if (menu.open) menu.close();
      else cancel();
      return;
    }
    if (help.open || menu.open) return;
    if (event.code === "Space") {
      const cursorOverCube = mouse && object.contains(document.elementFromPoint(mouse.x,mouse.y));
      if (event.target?.tagName !== "BUTTON" || cursorOverCube) {
        event.preventDefault();
        jumpToOtherSide();
      }
    }
    if (event.code === "KeyZ" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      undo();
    }
  });
  window.addEventListener("resize",layout);
  motion.addEventListener("change",draw);
  document.addEventListener("visibilitychange",() => {if (document.hidden) cancel();});
  layout();
})().catch(error => {
  console.error(error);
  document.getElementById("feedback").textContent = "Куб не запустился. Откройте игру в браузере с поддержкой WebGL.";
});
