// The sandbox's panel (its keys, its options, the last damage dealt, a notice line) and the labels over the dummies'
// heads (name, health, status chips with seconds left). DOM only; what to show comes from sandbox.js.
import { NOTICE_SECONDS, SANDBOX_KEYS, SANDBOX_OPTIONS, damageLine, dummyLabel, sandboxOf } from "./sandbox.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class SandboxView {
  /** send: (message) => void, for the option boxes. */
  constructor(send) {
    this.send = send;
    this.sb = null;
    this.root = el("div", "sandbox-panel");
    this.root.id = "sandbox";
    this.root.hidden = true;
    this.title = el("div", "sandbox-title", "Sandbox");
    this.keys = el("div", "sandbox-keys");
    for (const k of SANDBOX_KEYS) {
      const row = el("div", "sandbox-key");
      row.append(el("span", "sandbox-keycap", k.label), el("span", "sandbox-keytext", k.text));
      this.keys.append(row);
    }
    const chooser = el("div", "sandbox-key");
    chooser.append(el("span", "sandbox-keycap", "B, 1-5"), el("span", "sandbox-keytext", "Choose who you are (at once)"));
    this.keys.append(chooser);
    this.boxes = new Map();
    this.opts = el("div", "sandbox-options");
    for (const o of SANDBOX_OPTIONS) {
      const label = el("label", "sandbox-option");
      const box = el("input");
      box.type = "checkbox";
      box.dataset.option = o.name;
      box.addEventListener("change", () => {
        this.send({ t: "sandbox", op: "option", name: o.name, value: box.checked });
        box.blur(); // the keys go back to the game
      });
      label.append(box, el("span", "sandbox-keycap", o.label), el("span", "sandbox-keytext", o.text));
      this.opts.append(label);
      this.boxes.set(o.name, box);
    }
    this.damage = el("div", "sandbox-damage", "Last hit: none yet");
    this.notice = el("div", "sandbox-notice");
    this.notice.hidden = true;
    this.note = el("div", "sandbox-hint", "Esc frees the mouse to click the options.");
    this.root.append(this.title, this.keys, this.opts, this.damage, this.note);
    this.labels = [];
    this.labelRoot = el("div", "sandbox-labels");
    this.labelRoot.id = "sandbox-labels";
    this.noticeSeq = null;
    this.noticeAt = 0;
    document.body.append(this.root, this.notice, this.labelRoot);
  }

  /** A new game: shown only for a sandbox hello. */
  setup(hello) {
    this.sb = sandboxOf(hello);
    this.root.hidden = this.sb === null;
    if (this.sb && new URLSearchParams(globalThis.location?.search ?? "").has("range")) { // to try the guns: one line instead of the panel
      this.root.replaceChildren(el("div", "sandbox-hint", "Aim at the ground and press N for a target, G to go there. Y: look your weapon over. T: full ammunition. P: start again."), this.damage);
      Object.assign(this.root.style, { top: "auto", bottom: "40%", left: "16px", right: "auto", width: "230px" });
    }
    document.body.classList.toggle("sandbox", this.sb !== null);
    this.noticeSeq = null;
    this.notice.hidden = true;
    for (const l of this.labels) l.root.hidden = true;
  }

  /**
   * Draws a snap: the options, the damage line, the notice, and the labels. `frame` is the frame on screen (its players'
   * health), `snap` the latest snap's sandbox, `names` the hello's slot names, `labelAt(player)` the screen point above a
   * head or null, `now` seconds.
   */
  update(frame, sb, names, labelAt, now) {
    if (!this.sb || !sb) return;
    for (const o of SANDBOX_OPTIONS) {
      const box = this.boxes.get(o.name);
      if (box && box.checked !== Boolean(sb.options[o.name]) && document.activeElement !== box) box.checked = Boolean(sb.options[o.name]);
    }
    this.damage.textContent = damageLine(sb.last_damage, names) ?? "Last hit: none yet";
    if (sb.notice && sb.notice.seq !== this.noticeSeq) {
      this.noticeSeq = sb.notice.seq;
      this.noticeAt = now;
      this.notice.textContent = sb.notice.text;
    }
    this.notice.hidden = !(this.noticeSeq !== null && now - this.noticeAt < NOTICE_SECONDS);
    const rows = sb.dummies;
    while (this.labels.length < rows.length) {
      const root = el("div", "sandbox-label");
      const head = el("div", "sandbox-label-head");
      const chips = el("div", "sandbox-label-chips");
      root.append(head, chips);
      this.labelRoot.append(root);
      this.labels.push({ root, head, chips, chipKey: "" });
    }
    this.labels.forEach((label, i) => {
      const row = rows[i];
      const info = row ? dummyLabel(row, frame.players[row.slot], names) : null;
      const point = row ? labelAt(frame.players[row.slot], row.alive) : null;
      if (!info || !point) {
        label.root.hidden = true;
        return;
      }
      label.root.hidden = false;
      label.root.style.transform = `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px) translate(-50%, -100%)`;
      label.root.classList.toggle("enemy", info.team === 1);
      label.root.classList.toggle("down", !info.alive);
      label.head.textContent = info.head;
      const key = info.chips.join("|");
      if (key !== label.chipKey) {
        label.chipKey = key;
        label.chips.replaceChildren(...info.chips.map((c) => el("span", "sandbox-chip", c)));
      }
    });
  }

  /** Test hook: what the panel and labels show now. */
  get state() {
    return {
      visible: !this.root.hidden,
      keys: SANDBOX_KEYS.map((k) => k.label),
      options: Object.fromEntries([...this.boxes].map(([n, b]) => [n, b.checked])),
      damage: this.damage.textContent,
      notice: this.notice.hidden ? null : this.notice.textContent,
      labels: this.labels.filter((l) => !l.root.hidden).map((l) => ({ head: l.head.textContent, chips: [...l.chips.children].map((c) => c.textContent) })),
    };
  }
}
