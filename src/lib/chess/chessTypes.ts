export type ChessGameMode = '1v1' | '2v2' | 'vs_ai';

export type ChessTimeControl = 'bullet_1m' | 'blitz_3m' | 'blitz_5m' | 'rapid_10m' | 'casual';

export type ChessPieceColor = 'w' | 'b';

export type BotDifficulty = 'cadet' | 'navigator' | 'commander' | 'overlord';

export interface ChessPlayerSlot {
  playerId: string;
  name: string;
  avatar?: string;
  color: ChessPieceColor;
  teamSlot?: 1 | 2; // For 2v2: player 1 or player 2 of that color
  isAi?: boolean;
}

export interface ChessMoveProposal {
  proposerId: string;
  proposerName: string;
  from: string;
  to: string;
  promotion?: string;
  san?: string;
  timestamp: number;
}

export interface ChessClockState {
  whiteTimeMs: number;
  blackTimeMs: number;
  incrementMs: number;
  lastTickTimestamp: number;
  activeColor: ChessPieceColor;
  isRunning: boolean;
}

/** Which names the pieces start with in Voice Chess. */
export type VoiceNameSet = 'nigerian' | 'english' | 'mixed' | 'friends';

export interface VoicePiece {
  name: string;
  /** Spellings the recogniser produced when the player said this name. */
  heard: string[];
}

export interface VoiceChessState {
  nameSet: VoiceNameSet;
  /** Who is standing where, by square. */
  names: Record<ChessPieceColor, Record<string, VoicePiece>>;
  /** What just happened, by name: "Emeka captured Bisi!" */
  lastLine: string | null;
}

export interface ChessRoomState {
  mode: ChessGameMode;
  timeControl: ChessTimeControl;
  fen: string;
  pgn: string;
  history: string[]; // List of SAN moves
  turn: ChessPieceColor;
  isCheck: boolean;
  isCheckmate: boolean;
  isDraw: boolean;
  isStalemate: boolean;
  winner?: ChessPieceColor | 'draw';
  winReason?: string;
  
  whitePlayers: ChessPlayerSlot[];
  blackPlayers: ChessPlayerSlot[];
  spectators: string[]; // Player IDs
  
  clocks: ChessClockState;
  
  // 2v2 Team consultation proposals
  proposals: {
    w?: ChessMoveProposal | null;
    b?: ChessMoveProposal | null;
  };
  
  /** The side with a draw offer on the table. */
  drawOffer?: ChessPieceColor | null;
  /** How many half-moves had been played when each side last offered. */
  drawOfferedAt?: Record<ChessPieceColor, number | null>;

  /** How long each move took, in step with `history`. For replays and disputes. */
  moveTimesMs?: number[];
  startedAt?: number;

  botDifficulty?: BotDifficulty;
  lastMove?: { from: string; to: string; san: string } | null;

  /** Present only in Voice Chess, where every piece has a name to call. */
  voice?: VoiceChessState | null;
}
