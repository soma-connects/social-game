// The main board: a road over floating worlds in space, everybody's pod on it, and everything that happens to them, played in order.
import * as THREE from 'three';
import type { BoardEventKind, MapTheme } from '@/lib/types';
import { BOARD_GRAPH, FINISH_NODE } from '@/lib/gameRules';
import { shine } from '../../lobby/arcade/things';
import { bits, openWorld, type World, type WorldOptions } from '../openWorld';
import { beam, footing } from './glow';
import { addHeavens, rockShape, streak } from './heavens';
import { addLife } from './life';
import { fan, fit, makeCounter, makeDice, makePiece, poseAt, runAt, type Piece, type PieceLook, type Pose, type Spot } from './pieces';
import { DICE_MS, EFFECT_MS, HUE, ROADS, diceFor, kindOf, legMs, planMove, wayInk, type Happening, type Leg } from './road';
import { heap, skin } from './shapes';
import { addStars, makeSky } from './sky';
import { addTiles, type Lamp } from './tiles';
import { addTraffic } from './traffic';
import { CLEAR, fetchArt, openWorlds } from './world';

const { PI, sin, cos, min, max, abs, exp, floor, atan2, tan, random } = Math;
const TAU = PI * 2;
const clamp = (x: number, low = 0, high = 1) => min(high, max(low, x));

export interface BoardPiece extends PieceLook {
  at: number;
}

export { keepArt } from './world';

/** What there is to see. The game sends a new one whenever the room changes, and the scene plays the difference. */
export interface BoardPicture {
  theme: MapTheme;
  pieces: BoardPiece[];
  /** Whose turn it is, and who is looking. */
  turn: string;
  me: string;
  /** Follow whoever has the turn, see the whole road, or stay with the player of this id. */
  view: 'turn' | 'all' | (string & {});
  /** This player has just thrown the dice, and the room has not answered yet. */
  thrown: boolean;
  /** The newest roll. `at` tells one from the next. */
  move: { at: number; base: number } | null;
  /** The newest thing the board or a powerup did, and to whom. */
  event: (Happening & { id: string; who: string; kind: BoardEventKind }) | null;
  /** Somebody stands at a fork, with this many steps still to go. */
  fork: { at: number; left: number } | null;
}

/** What the words on top need to know, at the moment it is seen and not before. */
export type BoardNews = { kind: 'busy' | 'quiet' | 'landed' | 'step' | 'boom' } | { kind: 'event'; id: string };

export interface BoardOptions extends WorldOptions {
  grab: boolean;
  onNews: (news: BoardNews) => void;
  onTap: (what: { space?: number; player?: string }) => void;
}

export interface BoardWorld extends World {
  show: (picture: BoardPicture) => void;
}

interface Act {
  ms: number;
  /** Whose act it is: the camera goes with them. */
  who?: string;
  start?: () => void;
  during?: (k: number) => void;
  end?: () => void;
  began?: number;
}

interface Stander {
  piece: Piece;
  /** Its shadow, and a ring of its own colour, on the ground below. */
  foot: ReturnType<typeof footing>;
  hit: THREE.Mesh;
  /** Where the room says it is, once every act so far has been played. */
  at: number;
  /** Where it has got to on the screen, or is on its way to. */
  here: number;
  /** How far it has risen to pass over somebody. */
  hop: number;
  /** Where it is being drawn. */
  pose: Pose;
  /** Where it stands when nothing is happening, which is beside the others on the same space. */
  aside: THREE.Vector3;
  /** How big it is there, and how many there are: a crowd has to squeeze up. */
  fit: number;
  crowd: number;
  sign: string;
  /** How it is travelling right now, if it is. */
  how: Leg['how'] | null;
}

export const openBoard = (host: HTMLElement, options: BoardOptions, signal: AbortSignal): Promise<BoardWorld | null> => {
  let apply: (next: BoardPicture) => void = () => {}, failed: unknown;
  const paint = makeSky(), arriving = fetchArt();
  // Everything here has paint of its own, so there is no need for lamps to reflect.
  const opening = openWorld(host, options, signal, { ...paint, grab: options.grab, lamps: false }, async (set) => {
    const { scene, cam, calm, sky, stopped } = set;
    cam.near = 0.3;
    cam.far = 260;
    const art = await arriving.catch((e) => void (failed = e));
    if (!art) return null;
    paint.use(art);
    const stars = addStars(scene, art);
    // One picture at a time on to the graphics card, and never all of them in the first frame.
    let left = await stopped();
    for (const map of art.maps) {
      if (!left) set.gl.initTexture(map);
      left ||= await stopped();
    }
    art.free();
    if (left) return null;
    const land = openWorlds(scene, art), { about } = land, heavens = addHeavens(scene, art, calm);
    if (await stopped()) return null;
    const life = addLife(scene, about, calm);
    if (await stopped()) return null;
    const tiles = addTiles(scene, about);
    if (await stopped()) return null;
    const traffic = await addTraffic(scene, calm, stopped);
    if (!traffic) return null;

    /** Where a space is, and which way the road leaves it. */
    const spot: Spot = (id, out) => out.fromArray(about.spots[id]);
    const wayAt = (id: number) => ({ x: sin(about.ways[id][0]), z: cos(about.ways[id][0]) });
    /** The middle of the wormhole that stands beside a space. */
    const gateOf = (id: number) => {
      const near = about.extras.filter((e) => e.kind === 'portal' && !e.gold).map((e) => ({ at: new THREE.Vector3(...e.at), d: Math.hypot(e.at[0] - about.spots[id][0], e.at[2] - about.spots[id][2]) })).sort((a, b) => a.d - b.d)[0];
      return near && near.d < 5 ? near.at : null;
    };

    const dice = makeDice(), counter = makeCounter(), sparks = bits(scene, 130, 0.34), burst = bits(scene, 90, 0.5), dust = bits(scene, 26, 0.2);
    scene.add(dice.hand, counter.o);
    // The light over whoever's turn it is.
    const pillar = beam(1.0, 5.4, '#ffd98a', 0.4);
    scene.add(pillar);
    // The rock that comes for you.
    const ember = heap();
    ember.put(rockShape(0), '#a8452a', { gloss: 0.2, glow: 0.6 });
    const meteor = new THREE.Mesh(ember.done(), skin()), fire = shine('#ff8a3c', 3.4, 0.95), burn = streak(scene, '#ff8a3c', 0.045, 5);
    meteor.scale.setScalar(0.55);
    meteor.visible = fire.visible = burn.o.visible = false;
    scene.add(meteor, fire);
    // Never seen: they keep the paint of a ship ready, so the first real one does not hold up the picture.
    const spare = makePiece({ friend: { id: '', name: '', color: '#fff', team: null, away: false }, lives: 1, shield: true, frozen: true }, false), spareFoot = footing('#fff');
    spare.all.visible = spareFoot.o.visible = false;
    scene.add(spare.all, spareFoot.o);
    if (await stopped()) return null;

    let now: BoardPicture | null = null;
    const standers = new Map<string, Stander>(), touchable = new THREE.SphereGeometry(1.05, 10, 8), unseen = new THREE.MeshBasicMaterial({ visible: false });
    const lookOf = (id: string) => now!.pieces.find((p) => p.friend.id === id);

    // ---- What is being played ----
    const queue: Act[] = [];
    let playing = false, shake = 0, party = 0, rocket = 0;
    /** The road still to walk, lit up ahead of the piece. */
    let ahead: { path: number[]; done: number } | null = null;
    const news = options.onNews;
    const v = new THREE.Vector3(), w = new THREE.Vector3(), from = new THREE.Vector3(), tip = new THREE.Matrix4(), spin = new THREE.Matrix4();

    const boom = (at: THREE.Vector3, inks: string[], push = 5) => burst.fire(at, inks, push, { up: 1.6, fall: 3.2, life: 1.15 });
    /** What an event looks like where it happens. Some of them last as long as the act does. */
    const EFFECT: Partial<Record<BoardEventKind, (s: Stander, at: THREE.Vector3) => ((k: number) => void) | void>> = {
      shield_gain: (s, at) => {
        sparks.fire(at, ['#ffffff', '#5be7ff', '#9ff3ff'], 2.4, { fall: -0.6, life: 1.3 });
        return (k) => s.piece.bubble.scale.setScalar(max(0.01, 1 + 0.5 * sin(min(1, k * 1.6) * PI) - (1 - min(1, k * 2.2)) ** 2));
      },
      shield_block: (s, at) => {
        boom(at, ['#ffffff', '#6fe9ff', '#2f9bff'], 5);
        s.piece.bubble.visible = true;
        return (k) => s.piece.bubble.scale.setScalar(max(0.01, k < 0.4 ? 1 + k * 1.4 : 1.56 * (1 - (k - 0.4) / 0.6)));
      },
      supply_drop: (s, at) => sparks.fire(at, ['#ffe27a', '#ffc21f', '#fff6d0'], 3, { up: 4.2, fall: 5, life: 1.5 }),
      dare: (s, at) => sparks.fire(at, ['#ffffff', '#ff5db8', '#ffc0e6'], 3.4, { up: 2, fall: 2 }),
      duel: (s, at) => sparks.fire(at, ['#ff4a4a', '#ffffff', '#4aa8ff'], 3.6, { up: 2, fall: 2 }),
      freeze: (s, at) => {
        sparks.fire(at, ['#ffffff', '#bfeaff', '#6fc6ff'], 2.6, { fall: 1.4 });
        return (k) => s.piece.ice.scale.setScalar(max(0.01, min(1, k * 2.4)));
      },
      bomb: (s, at) => {
        boom(at, ['#fff3c0', '#ff9a3c', '#ff3d2c', '#5a2a2a'], 6.5);
        shake = 1;
        news({ kind: 'boom' });
      },
      finish: () => void (party = 5.2),
    };
    EFFECT.shield_up = EFFECT.shield_gain;

    /** Plays one part of a journey. */
    const travel = (s: Stander, leg: Leg, after: number, tell?: () => void): Act => {
      let step = 0, hit = false;
      const gate = leg.how === 'warp' ? gateOf(leg.path[0]) : null, steps = leg.path.length - 1, inks = leg.how === 'warp' ? ['#ffffff', '#c79bff', '#7f5bff'] : leg.how === 'boost' ? ['#fff3c0', '#ffb347', '#5be7ff'] : ['#ffffff', '#b9a5ff', '#7f8bff'];
      return {
        ms: legMs(leg),
        who: s.piece.all.name,
        start: () => {
          s.how = leg.how;
          s.here = leg.path[steps];
          standAside();
          tell?.();
          ahead = leg.how === 'walk' ? { path: leg.path, done: 0 } : null;
          if (leg.how !== 'walk') counter.say('');
          if (leg.how === 'knocked') {
            meteor.visible = fire.visible = burn.o.visible = leg.by !== 'mine';
            spot(leg.path[0], w).y += 0.7;
            from.copy(w).add(v.set(-7, 9, -6));
          } else if (leg.how !== 'walk') sparks.fire(spot(leg.path[0], v).setY(v.y + 0.9), inks, 3);
        },
        during: (k) => {
          poseAt(spot, leg, k, s.pose, gate);
          if (leg.how === 'walk') {
            const i = min(steps, floor(runAt(k, steps) + 0.02));
            if (i !== step) {
              step = i;
              ahead = { path: leg.path, done: i };
              tiles.press(leg.path[i]);
              dust.fire(spot(leg.path[i], v), ['#ffffff', '#a9e9ff'], 1.3, { up: 0.6, fall: 1.2, life: 0.5 });
              news({ kind: 'step' });
            }
            counter.say(String(steps - i + after || ''));
            return;
          }
          if (leg.how === 'knocked') {
            const g = min(1, k / 0.3);
            meteor.position.lerpVectors(from, w, g * g);
            fire.position.copy(meteor.position);
            burn.u.b.value.copy(meteor.position);
            burn.u.a.value.lerpVectors(meteor.position, from, min(1, 6 / max(0.1, meteor.position.distanceTo(from))));
            burn.u.k.value = 1.6 * min(1, k * 14);
            meteor.rotation.set(k * 30, k * 22, 0);
            if (g === 1 && !hit) {
              hit = true;
              meteor.visible = fire.visible = burn.o.visible = false;
              boom(w, ['#fff3c0', '#ff9a3c', '#ff4d2c', '#7a4a4a'], 6);
              shake = 0.8;
              news({ kind: 'boom' });
            }
          } else if (k > 0.62 && !hit && leg.how === 'warp') {
            hit = true;
            sparks.fire(spot(leg.path[steps], v).setY(v.y + 0.9), inks, 3.4);
          }
        },
        end: () => {
          ahead = null;
          tiles.press(leg.path[steps]);
          s.how = null;
          if (leg.how !== 'walk') sparks.fire(spot(leg.path[steps], v).setY(v.y + 0.4), inks, 2.2);
        },
      };
    };

    // ---- What changed since the last picture ----
    const dress = (s: Stander, look: PieceLook) => {
      s.piece.wear(look);
      s.piece.bubble.scale.setScalar(1);
      s.piece.ice.scale.setScalar(1);
    };
    const standAside = () => {
      const crowd: Record<number, Stander[]> = {};
      standers.forEach((s) => (crowd[s.here] ??= []).push(s));
      for (const [id, list] of Object.entries(crowd)) {
        const kind = kindOf(+id), roomy = kind === 'start' || kind === 'finish';
        list.forEach((s, i) => {
          const [x, z] = fan(i, list.length, roomy, wayAt(+id));
          s.aside.set(x, 0, z);
          s.fit = fit(list.length, roomy);
          s.crowd = roomy ? list.length : 1;
        });
      }
    };
    const roster = (next: BoardPicture) => {
      for (const [id, s] of standers) {
        if (next.pieces.some((p) => p.friend.id === id)) continue;
        s.piece.all.removeFromParent();
        s.foot.scrap();
        s.piece.scrap();
        standers.delete(id);
      }
      for (const look of next.pieces) {
        const { friend } = look, sign = [friend.name, friend.color].join('|'), old = standers.get(friend.id);
        if (old?.sign === sign) continue;
        old?.piece.all.removeFromParent();
        old?.piece.scrap();
        old?.foot.scrap();
        const piece = makePiece(look, friend.id === next.me), hit = new THREE.Mesh(touchable, unseen);
        hit.position.y = 0.7;
        hit.userData.player = friend.id;
        piece.all.name = friend.id;
        piece.all.add(hit);
        scene.add(piece.all);
        const foot = footing(friend.color);
        scene.add(foot.o);
        if (old) {
          Object.assign(old, { piece, foot, hit, sign });
          continue;
        }
        standers.set(friend.id, { piece, foot, hit, sign, at: look.at, here: look.at, hop: 0, how: null, fit: 1, crowd: 1, aside: new THREE.Vector3(), pose: { at: spot(look.at, new THREE.Vector3()), lift: 0, size: 1, tumble: 0 } });
      }
    };

    // ---- The camera: over somebody's shoulder, or far enough away to see it all ----
    const focus = new THREE.Vector3(0, 0, 0), wantFocus = new THREE.Vector3();
    const eye = { turn: PI + 0.9, tilt: 0.62, far: 92, tip: 0.5, spin: 0 }, want = { turn: 0, tilt: 0.3, far: 13, tip: 0, spin: 0 }, hand = { turn: 0, tilt: 0, zoom: 1 }, held = { ...hand };
    let since = 0;
    const letGo = () => Object.assign(hand, { turn: 0, tilt: 0, zoom: 1 });
    /** Points a few spaces down the road from a space. Both ways count at a fork. */
    const further = (id: number, n: number, out: THREE.Vector3) => {
      let on = [id];
      out.set(0, 0, 0);
      for (let i = 0; i < n; i += 1) on = on.flatMap((x) => (BOARD_GRAPH[x].next.length ? BOARD_GRAPH[x].next : [x]));
      on.forEach((x) => out.add(spot(x, v)));
      return out.divideScalar(on.length);
    };

    apply = (next) => {
      const was = now;
      now = next;
      if (was?.theme !== next.theme) paint.dye(next.theme);
      roster(next);
      if (next.thrown && !was?.thrown) dice.throwThem();
      if (!was) {
        next.pieces.forEach((p) => dress(standers.get(p.friend.id)!, p));
        standAside();
        return;
      }
      const rolled = next.move && next.move.at !== was.move?.at ? next.move : null, event = next.event && next.event.id !== was.event?.id ? next.event : null;
      if (!next.thrown && was.thrown && !rolled && !queue.length) dice.away();
      if (was.view !== next.view || was.turn !== next.turn) letGo();
      let told = false;
      const tell = () => {
        if (event && !told) news({ kind: 'event', id: event.id });
        told = true;
      };
      if (rolled) {
        let down = false;
        queue.push({
          ms: DICE_MS,
          who: next.turn,
          start: () => dice.land(diceFor(rolled.base, rolled.at)),
          during: (k) => {
            if (k < 0.55 || down) return;
            down = true;
            news({ kind: 'landed' });
          },
          end: () => dice.away(),
        });
      }
      for (const look of next.pieces) {
        const s = standers.get(look.friend.id)!, mine = event?.who === look.friend.id ? event : null, before = was.pieces.find((p) => p.friend.id === look.friend.id);
        const legs = s.at === look.at && !(mine && mine.from !== undefined && mine.kind === 'wormhole') ? [] : planMove(s.at, look.at, mine);
        s.at = look.at;
        if (!legs.length) s.here = look.at;
        legs.forEach((leg, i) => queue.push(travel(s, leg, next.fork && look.friend.id === next.turn ? next.fork.left : 0, leg.how === 'walk' || i < legs.length - 1 ? undefined : tell)));
        const show = mine && !legs.some((l) => l.how !== 'walk') ? EFFECT[mine.kind] : undefined;
        if (mine && !legs.some((l) => l.how !== 'walk')) {
          let on: ((k: number) => void) | void;
          queue.push({
            ms: mine.kind === 'finish' ? 3600 : EFFECT_MS,
            who: look.friend.id,
            start: () => {
              tell();
              // What you are given is there from the start. What you lose goes at the end.
              if (['shield_gain', 'shield_up', 'freeze'].includes(mine.kind)) s.piece.wear(look);
              on = show?.(s, s.piece.all.position.clone().add(new THREE.Vector3(0, 0.9, 0)));
            },
            during: (k) => on && on(k),
          });
        }
        if (!before || before.lives !== look.lives || before.shield !== look.shield || before.frozen !== look.frozen || before.friend.away !== look.friend.away) queue.push({ ms: 0, start: () => dress(s, lookOf(look.friend.id) ?? look) });
      }
      if (event) queue.push({ ms: 0, start: tell });
      standAside();
      if (queue.length && !playing) {
        playing = true;
        letGo();
        news({ kind: 'busy' });
      }
    };

    /** Moves the show on to this moment, however long ago the last picture was. */
    const direct = (ms: number) => {
      // When things pile up, play them faster rather than fall behind the room.
      const pace = queue.length > 12 ? 2 : 1;
      let start = ms;
      while (queue.length) {
        const act = queue[0];
        if (act.began === undefined) {
          act.began = start;
          act.start?.();
        }
        const k = act.ms ? clamp(((ms - act.began) * pace) / act.ms) : 1;
        act.during?.(k);
        if (k < 1) return;
        act.end?.();
        start = min(ms, act.began + act.ms / pace);
        queue.shift();
      }
      if (!playing) return;
      playing = false;
      counter.say(now?.fork ? String(now.fork.left) : '');
      news({ kind: 'quiet' });
    };

    const lamps = new Map<number, Lamp>(), gold = new THREE.Color('#ffc83d'), own = new THREE.Color(), ways = new Map(ROADS.map((road) => [road, new THREE.Color(wayInk(road.nodes[1]))]));
    return {
      tap: (hit) => {
        const o = hit([...[...standers.values()].map((s) => s.hit), tiles.touch]);
        if (!o) return;
        options.onTap(o === tiles.touch ? { space: tiles.idOf(o.userData.instance) } : { player: o.userData.player });
      },
      drag: (x, y) => {
        hand.turn -= x * 3.4;
        hand.tilt = clamp(hand.tilt + y * 1.7, -0.55, 1.05);
      },
      zoom: (by) => void (hand.zoom = clamp(hand.zoom / by, 0.45, 2.6)),
      beat: (t, dt, view) => {
        if (!now) return;
        direct(t * 1000);
        since += dt;
        const ease = (speed: number) => 1 - exp(-dt * speed), all = now.view === 'all';

        // ---- Where the camera wants to be ----
        const tallShape = view.width / view.height < 0.85, fov = tallShape ? 60 : 46, clear = max(80, view.floor - view.top);
        if (cam.fov !== fov) {
          cam.fov = fov;
          cam.updateProjectionMatrix();
        }
        const half = tan((fov * PI) / 360), who = now.view !== 'turn' ? now.view : queue[0]?.who ?? now.turn, s = standers.get(who) ?? standers.get(now.turn) ?? [...standers.values()][0];
        const wide = view.width / view.height;
        let chase = false;
        want.tip = want.spin = 0;
        if (all || !s) {
          // The whole road from above, with the galaxy turned round behind it. On a wide screen it runs from left to right.
          const lying = wide > 1.15, [long, high] = lying ? [62, 38] : [39, 50];
          wantFocus.set(0.4, 2.6, -1.6);
          Object.assign(want, { turn: lying ? -PI / 2 : PI, tilt: 0.92, tip: 0.86, spin: lying ? -PI / 2 : 0, far: max(long / (2 * half * wide), high / (2 * half * (clear / view.height))) });
        } else {
          const atFork = now.fork && !queue.length && s.here === now.fork.at, p = s.pose.at;
          let on = s.here;
          if (ahead && s.how) {
            const i = ahead.done, path = ahead.path, n = path.length - 1;
            on = path[i];
            if (i + 3 <= n) spot(path[i + 3], w);
            else further(path[n], i + 3 - n, w);
          } else further(on, 3, w);
          // Thrown off its feet, it is somewhere else than `on`. The view turns to how the road runs there, and never round to watch it land.
          w.sub(s.how && !ahead ? spot(on, v) : p);
          const long = Math.hypot(w.x, w.z), [side, high] = about.eyes[on].slice(tallShape ? 0 : 2), thrown = s.how === 'knocked' || s.how === 'pulled' || s.how === 'home', reach = atFork ? 3.2 : thrown ? 1.4 : 3.9;
          // It looks a little way down the road. Turned or brought closer by hand, the ship is what somebody wants to see, so that takes the middle.
          const ownWay = 1 - 0.9 * clamp(max(Math.abs(hand.turn) / 0.8, (1 - hand.zoom) / 0.45)), front = long > 0.4 ? (reach * ownWay) / long : 0;
          chase = thrown;
          if (long > 0.4) want.turn = atan2(w.x, w.z) + (atFork ? 0 : side);
          want.tilt = atFork ? 0.68 : high;
          // On a phone held sideways the words leave little room, so from further away.
          want.far = ((atFork ? 16 : tallShape ? 13 : 12.4) + (s.crowd > 3 && !s.how ? (tallShape ? 3 : 1.5) : 0) + (thrown ? 2.5 : 0)) * clamp((0.62 * view.height) / clear, 1, 1.5);
          wantFocus.set(p.x + w.x * front, p.y + 0.8 + s.pose.lift * (thrown ? 0.92 : 0.25), p.z + w.z * front);
          if (party > 0 || (s.here === FINISH_NODE && !queue.length)) {
            want.turn = eye.turn + (calm ? 0 : 0.09);
            want.tilt = 0.3;
            want.far = 15;
            wantFocus.copy(spot(FINISH_NODE, v)).setY(v.y + 2);
          }
        }
        // It starts far out and comes in, slowly at first.
        const speed = calm ? 14 : 0.9 + 2.5 * clamp(since / 2.4) ** 2;
        focus.lerp(wantFocus, ease(speed * (chase ? 2.4 : 1.25)));
        const round = ((want.turn - eye.turn + PI) % TAU + TAU) % TAU - PI;
        eye.turn += round * ease(speed * (queue.length ? 0.72 : 0.85));
        eye.tilt += (want.tilt - eye.tilt) * ease(speed);
        eye.far += (want.far - eye.far) * ease(speed);
        eye.tip += (want.tip - eye.tip) * ease(speed);
        eye.spin += (want.spin - eye.spin) * ease(speed);
        held.turn += (hand.turn - held.turn) * ease(12);
        held.tilt += (hand.tilt - held.tilt) * ease(12);
        held.zoom += (hand.zoom - held.zoom) * ease(10);
        shake *= exp(-dt * 5);
        const a = eye.turn + held.turn, b = clamp(eye.tilt + held.tilt, 0.04, 1.5), far = eye.far * held.zoom, jolt = calm ? 0 : shake * 0.22;
        cam.position.set(focus.x - sin(a) * cos(b) * far + sin(t * 71) * jolt, focus.y + sin(b) * far + sin(t * 83) * jolt, focus.z - cos(a) * cos(b) * far);
        cam.lookAt(focus);
        cam.setViewOffset(view.width, view.height, 0, view.height / 2 - (view.top + clear / 2), view.width, view.height);
        cam.updateMatrixWorld();
        CLEAR.value = max(26, far * 1.25);
        paint.sky.turn.value.setFromMatrix4(tip.makeRotationX(eye.tip).multiply(spin.makeRotationY(eye.spin)));

        // ---- The ships ----
        const active = standers.get(now.turn), star = active ? active.piece.all.position : null;
        standers.forEach((x) => {
          const { piece, pose, foot } = x, { all: o } = piece;
          if (!x.how) {
            spot(x.here, v);
            pose.at.lerp(v, ease(9));
            pose.lift += -pose.lift * ease(9);
            pose.size += (1 - pose.size) * ease(9);
            pose.tumble = 0;
          }
          const mine = x === active, still = x.how ? 0 : 1, id = x.how && ahead ? ahead.path[ahead.done] : x.here;
          // Never too small to make out, however far away.
          const size = clamp(pose.at.distanceTo(cam.position) / 14.5, 1, 3.9) * (mine ? 1.1 : 1) * (x.how ? 1 : x.fit);
          v.copy(pose.at).addScaledVector(x.aside, still * size ** 0.75);
          o.position.lerp(v, x.how ? 1 : ease(12));
          if (since < 0.1) o.position.copy(v);
          // It goes over the heads of whoever is in the way.
          let over = 0;
          if (x.how === 'walk') standers.forEach((other) => {
            const at = other.piece.all.position;
            if (other !== x) over = max(over, 1 - Math.hypot(at.x - pose.at.x, at.z - pose.at.z) / 2.7);
          });
          x.hop += (1.45 * min(1, over * 1.7) - x.hop) * ease(x.how ? 11 : 6);
          const lift = pose.lift + x.hop;
          o.position.y = pose.at.y + 0.5 * size ** 0.6 + lift + (calm || lookOf(o.name)?.frozen ? 0 : sin(t * 1.7 + o.id) * 0.055);
          o.scale.setScalar(max(0.001, size * pose.size));
          const [round, up] = about.ways[id];
          piece.beat({ t, dt, calm, cam: cam.position, flying: !!x.how, pushed: x.how === 'knocked' || x.how === 'pulled' || x.how === 'home', ready: mine && now!.thrown, theirs: mine && !queue.length, won: x.here === FINISH_NODE && !x.how, way: round, sunny: clamp((about.lit[id][1] - 0.6) / 0.6, 0.35, 1), tumble: pose.tumble, star: all ? null : star });
          foot.o.position.set(o.position.x, pose.at.y + 0.04, o.position.z);
          foot.o.rotation.set(-up, round, 0, 'YXZ');
          foot.o.scale.setScalar(max(0.001, size * pose.size));
          foot.o.visible = lift < 4 && pose.size > 0.3;
          foot.beat(1 / (1 + max(0, lift) * 0.8), mine && !queue.length ? 1 : 0, calm ? 0.3 : (t * 0.6) % 1, ease(6));
          (piece.bubble.material as THREE.ShaderMaterial).uniforms.p.value = 0.85 + 0.25 * sin(t * 2.4);
          if (!mine) return;
          pillar.position.copy(foot.o.position);
          pillar.scale.set(size * 0.95, size ** 0.7, size * 0.95);
          pillar.visible = pose.size > 0.4;
          pillar.material.uniforms.p.value = (0.32 + (calm ? 0 : 0.07 * sin(t * 2.6))) * (queue.length ? 0.6 : 1);
          counter.o.position.copy(o.position).add(w.set(0, 2.42 * size, 0));
          counter.o.scale.setScalar(0.92 * size);
        });
        // Where names would cover each other, the one nearest to you stays.
        const names = [...standers.values()].map((x) => {
          const o = x.piece.tag, size = x.piece.all.scale.x, far = cam.position.distanceTo(x.piece.all.position);
          v.copy(x.piece.all.position).setY(x.piece.all.position.y + o.position.y * size).project(cam);
          return { o, x: v.x * wide, y: v.y, r: size / (far * half), rank: x === active ? 0 : x.piece.all.name === now!.me ? 1 : far };
        }).sort((a, b) => a.rank - b.rank);
        names.forEach((a, i) => {
          a.o.userData.off = names.slice(0, i).some((b) => !b.o.userData.off && abs(a.x - b.x) < (a.r + b.r) * 0.42 && abs(a.y - b.y) < (a.r + b.r) * 0.17);
          a.o.material.opacity += ((a.o.userData.off ? 0 : 1) - a.o.material.opacity) * ease(8);
        });
        burn.u.asp.value = cam.aspect;

        // ---- The road ----
        lamps.clear();
        if (ahead) {
          const { path, done } = ahead, last = path.length - 1;
          for (let i = done + 1; i <= last; i += 1) lamps.set(path[i], { ink: gold, power: i === last ? 1 + 0.35 * sin(t * 9) : 0.55 + 0.25 * sin(t * 8 - i * 0.9) });
        } else if (now.fork && !queue.length) {
          for (const road of ROADS) {
            if (road.nodes[0] !== now.fork.at) continue;
            road.nodes.slice(1, -1).forEach((id, i) => {
              if (kindOf(id) === 'step') lamps.set(id, { ink: ways.get(road)!, power: i < now!.fork!.left ? 0.8 + 0.25 * sin(t * 5 - i * 0.7) : 0.34 });
            });
          }
        } else if (active) lamps.set(active.here, { ink: kindOf(active.here) === 'step' ? gold : own.set(HUE[kindOf(active.here)]), power: 0.3 + 0.14 * sin(t * 3.4) });
        tiles.beat(t, dt, lamps);
        dice.beat(dt, cam, clamp(wide * 1.55, 0.72, 1.15));
        land.t.value = t;
        stars(t, set.gl.getPixelRatio(), paint.sky.turn.value);
        heavens(calm ? 0 : t, dt, cam);
        life(t, set.gl, cam);
        traffic(calm ? 0 : t, cam);
        [sparks, burst, dust].forEach((x) => x.beat(dt));

        // Fireworks round the core when somebody gets there.
        if (party > 0) {
          party -= dt;
          rocket -= dt;
          if (rocket < 0) {
            rocket = 0.34;
            const inks = [['#ffe27a', '#ffffff', '#ff9a3c'], ['#ff5db8', '#ffffff', '#b57bff'], ['#5be7ff', '#ffffff', '#6dffb0']][floor(random() * 3)];
            (floor(party * 3) % 2 ? sparks : burst).fire(spot(FINISH_NODE, v).add(w.set((random() - 0.5) * 9, 3 + random() * 4, (random() - 0.5) * 9)), inks, 5.5, { fall: 1.8, life: 1.5 });
          }
        }
      },
    };
  });
  return opening.then((world) => {
    // Without its pictures there is no board, and the flat one takes over.
    if (!world && failed && !signal.aborted) throw failed;
    return world && { ...world, show: (picture: BoardPicture) => apply(picture) };
  });
};
