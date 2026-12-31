// The Worker entry point. All request logic lives in square.js so it can be tested in Node.
import { Square } from "./square.js";

const square = new Square();

export default {
  async fetch(request, env) {
    return square.handle(request, env);
  },

  async scheduled(controller, env) {
    await square.cleanup(env);
  },
};
