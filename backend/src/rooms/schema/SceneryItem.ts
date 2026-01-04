import { Schema, type } from "@colyseus/schema";

export class Effect extends Schema {
  @type("string") type: string = "";
  @type("string") options: string = ""; // JSON string to store any options
}

export class SceneryItem extends Schema {
  @type("string") id: string = "";
  @type("string") spriteKey: string = "";
  @type("number") x: number = 0;
  @type("number") y: number = 0;
  @type("number") rotation: number = 0; // in radians
  @type("number") width: number = 40; // default width
  @type("number") height: number = 60; // default height
  @type([Effect]) effects: Effect[] = []; // array of effect objects

  constructor(
    id: string,
    spriteKey: string,
    x: number,
    y: number,
    rotation: number = 0,
    width: number = 40,
    height: number = 60,
    effects: any[] = []
  ) {
    super();
    this.id = id;
    this.spriteKey = spriteKey;
    this.x = x;
    this.y = y;
    this.rotation = rotation;
    this.width = width;
    this.height = height;

    // Convert plain objects to Effect instances
    this.effects = effects.map((effectData) => {
      const effect = new Effect();
      effect.type = effectData.type || "";
      effect.options =
        typeof effectData.options === "string"
          ? effectData.options
          : JSON.stringify(effectData.options || {});
      return effect;
    });
  }
}
