import { Schema, type, MapSchema } from "@colyseus/schema";
import { SceneryItem } from "./SceneryItem";

export class Player extends Schema {
  @type("string") id: string = "";
  @type("string") nickname: string = "";
  @type("number") x: number = 0;
  @type("number") y: number = 0;
  @type("number") vx: number = 0;
  @type("number") vy: number = 0;
  @type("boolean") isHost: boolean = false;
}

export class GameState extends Schema {
  @type({ map: Player }) players = new MapSchema<Player>();
  @type({ map: SceneryItem }) sceneryItems = new MapSchema<SceneryItem>();
  @type("string") mediaServiceUrl: string = "";
  @type("boolean") isStreaming: boolean = false;
}
