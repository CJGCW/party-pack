import Phaser from 'phaser';
import { DANGER, FLOOR_DARK, GOLD, GOOD, INK, SKY, block } from '../art';
import { burst } from '../fx';
import type { BoardView } from '../../../shared/boards';
import { LANE_PITCHES, LANES, LEAD_MS, START_MS, TEMPOS, chartFor, type Hit, type Note, type NoteRound, type NoteState } from '../../../shared/games/noteRush';
import { serverNow } from '../../clock';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { lag, soundOut, tone } from '../sound/engine';
import { playToClock, tuneFor, type Style } from '../sound/music';

type Slot = BoardSlot<NoteState, NoteState>;

const BOARD_W = 320;
const BOARD_H = 520;
const LINE_Y = 450;
const LANE_COLORS = [DANGER, GOLD, GOOD, SKY];
const HIT_COLORS: Record<Hit, number> = { perfect: GOLD, good: GOOD, ok: 0x9a93b8, miss: DANGER, stray: DANGER };
/** Notes are scheduled to play this far ahead. */
const SCHEDULE_AHEAD_MS = 400;
/** The band each round. */
const STYLES: Style[] = ['bounce', 'sport', 'dance', 'arcade'];

/** The TV during Note Rush: everyone's lanes side by side (see ../boardsScene), the same notes falling on each, and the tune playing. */
export class NoteRushScene extends BoardsScene<NoteState, NoteRound> {
  static readonly KEY = 'note-rush';
  protected readonly title = 'NOTE RUSH';
  protected readonly scoring = 'best';
  protected readonly boardW = BOARD_W;
  protected readonly boardH = BOARD_H;
  private chart: Note[] = [];
  private chartKey = '';
  private judgedAt = new Map<string, number>();
  private band: { epoch: number; stop: () => void } | null = null;
  /** Notes (by index) already handed to the audio clock. */
  private scheduled = new Set<number>();

  constructor() {
    super(NoteRushScene.KEY);
  }

  protected statusText(board: BoardView<NoteState>) {
    return `${board.boardScore}${board.state.combo >= 5 ? ` · x${board.state.combo}` : ''}`;
  }

  /** The tune stops when the game does. */
  protected setup() {
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.playBand(null));
  }

  protected onSnapshot(slot: Slot, prev: NoteState, next: NoteState) {
    if (next.judgedId === prev.judgedId) return;
    this.judgedAt.set(slot.playerId, performance.now());
    if (next.judged === 'perfect' || next.judged === 'good') {
      const at = this.screenOf(slot, (next.judgedLane + 0.5) * (BOARD_W / LANES), LINE_Y);
      burst(this, at.x, at.y, LANE_COLORS[next.judgedLane], next.judged === 'perfect' ? 14 : 7);
    }
  }

  protected drawStatic(_slot: Slot, g: Phaser.GameObjects.Graphics) {
    g.fillStyle(FLOOR_DARK, 1).fillRect(0, 0, BOARD_W, BOARD_H);
    const w = BOARD_W / LANES;
    for (let l = 0; l < LANES; l++) g.fillStyle(LANE_COLORS[l], 0.08).fillRect(l * w + 4, 40, w - 8, BOARD_H - 50);
    g.fillStyle(INK, 1).fillRect(0, LINE_Y - 4, BOARD_W, 8);
    g.fillStyle(0xffffff, 0.85).fillRect(0, LINE_Y - 2, BOARD_W, 4);
  }

  /** The band behind the notes, in step with them: they fall on eighths counted from START_MS. */
  private playBand(round: NoteRound | null) {
    if ((round?.epoch ?? null) === (this.band?.epoch ?? null)) return;
    this.band?.stop();
    this.band = null;
    if (!round) return;
    const bpm = TEMPOS[Math.min(round.round, TEMPOS.length - 1)];
    const beat = 60_000 / bpm;
    // The chart calls every other eighth the beat; bring the band in on the last of those before the notes.
    const eighths = Math.round(START_MS / (beat / 2));
    const first = round.epoch + START_MS + (eighths % 2 ? beat / 2 : 0) - beat;
    const tune = tuneFor('note-rush', STYLES[round.round % STYLES.length], { bpm, key: 3, minor: false });
    this.band = { epoch: round.epoch, ...playToClock(tune, () => (serverNow() + lag() * 1000 - first) / beat, (b) => ({ lead: false, comp: b >= 8, bass: b >= 4 })) };
  }

  /** Plays the notes: each a pluck at its lane's pitch, handed to the audio clock a little ahead. */
  private playNotes(t: number) {
    const to = soundOut('music');
    if (!to) return;
    this.chart.forEach((n, i) => {
      if (this.scheduled.has(i) || n.at < t - 50 || n.at > t + SCHEDULE_AHEAD_MS) return;
      this.scheduled.add(i);
      const when = to.ctx.currentTime + Math.max(0, (n.at - t) / 1000 - lag());
      const f = LANE_PITCHES[n.lane][n.high ? 1 : 0];
      tone(to.ctx, to.out, when, { f, ms: 380, type: 'triangle', v: 0.34, attack: 6 });
      tone(to.ctx, to.out, when, { f: f * 2, ms: 160, v: 0.1 });
    });
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics) {
    const v = this.view!;
    const round = v.round;
    const key = `${v.seed}|${round.round}`;
    if (key !== this.chartKey) {
      this.chartKey = key;
      this.chart = chartFor(v.seed, round.round);
      this.scheduled.clear();
    }
    const t = serverNow() - round.epoch;
    // The music plays once, with the first board.
    if (slot === this.slots[0]) {
      this.playBand(v.phase === 'play' ? round : null);
      if (v.phase === 'play') this.playNotes(t);
    }
    const s = slot.curr!.snap;
    const hit = new Set(s.hit);
    const w = BOARD_W / LANES;
    this.chart.forEach((n, i) => {
      if (hit.has(i) || n.at < t - 200 || n.at > t + LEAD_MS) return;
      const y = LINE_Y - ((n.at - t) / LEAD_MS) * (LINE_Y - 40);
      block(g, n.lane * w + 8, y - 15, w - 16, 30, LANE_COLORS[n.lane], n.at < t ? 0.4 : 1);
    });
    // The last tap's judgement, flashing on its lane at the line.
    const at = this.judgedAt.get(slot.playerId);
    if (at !== undefined && s.judged) {
      const k = (performance.now() - at) / 300;
      if (k < 1) g.fillStyle(HIT_COLORS[s.judged], 0.6 * (1 - k)).fillRect(s.judgedLane * w + 4, LINE_Y - 30, w - 8, 60);
    }
  }
}
