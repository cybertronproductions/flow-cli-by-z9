#!/usr/bin/env node
"use strict";
process.env.FLOW_CDP_URL = "http://127.0.0.1:9";

// Checa o parser do batchexecute do flow.google.com com uma resposta real (formato rt=c).
const assert = require("node:assert");
const { parseBatchResponse, generationMedia } = require("../src/flow-http-contract");

const ok = ')]}\'\n\n107\n[["wrb.fr","nzlxg","[20424,2,3,3,null,20424,[1794062968,888000000]]",null,null,null,"generic"],["di",296]]\n25\n[["e",4,null,null,143]]\n';
assert.deepStrictEqual(parseBatchResponse(ok, "nzlxg")[0], 20424);
const failed = ')]}\'\n\n60\n[["wrb.fr","as29s",null,null,null,[3],"generic"]]\n';
assert.throws(() => parseBatchResponse(failed, "as29s"), (error) => error.code === "RPC_ERROR");
assert.throws(() => parseBatchResponse(ok, "Zzl0ze"), (error) => error.code === "CONTRACT_DRIFT");

// Resposta de geração (formatos reais de 2026-10-09). Errar aqui = reenviar o que já gerou (cobra em dobro).
const imageGen = [[["11111111-1111-4111-8111-111111111111", null, "22222222-2222-4222-8222-222222222222", null, null, null,
  [[null, 127869474, null, null, null, null, 1, "prompt", 36, null, null, "22222222-2222-4222-8222-222222222222", null,
    "https://flow-content.google/image/11111111-1111-4111-8111-111111111111?Expires=1&KeyName=k&Signature=s", 3]], null, [1376, 768]]]];
assert.deepStrictEqual(generationMedia(imageGen, "image"), [{ id: "11111111-1111-4111-8111-111111111111", url: "https://flow-content.google/image/11111111-1111-4111-8111-111111111111?Expires=1&KeyName=k&Signature=s" }]);
const videoGen = [null, 20161, [["33333333-3333-4333-8333-333333333333", null, null, ["Drone", [1791607287], null, null, "44444444-4444-4444-8444-444444444444"], "55555555-5555-4555-8555-555555555555"]],
  [["44444444-4444-4444-8444-444444444444", "55555555-5555-4555-8555-555555555555", "33333333-3333-4333-8333-333333333333", null, null, [[1791607287], "prompt"]]]];
assert.deepStrictEqual(generationMedia(videoGen, "video"), [{ id: "44444444-4444-4444-8444-444444444444", url: null }]);
assert.deepStrictEqual(generationMedia([null, 20161, [], []], "video"), []);
// Amarração envio -> requisição pelo prompt INTEIRO (f.req = JSON dentro de JSON). Prompts de personagem fixa
// dividem centenas de caracteres no começo; aspas e = & < > não podem quebrar a comparação.
const { carriesPrompt } = require("../scripts/image-direct");
const pre = "Ava (exactly the woman in the attached reference images: same face, pale green eyes) stands in the desert, ";
const fakeReq = (prompt) => ({ postData: () => new URLSearchParams({ "f.req": JSON.stringify([[["ogiZ0b", JSON.stringify([null, [[prompt, 1]], "x"]), null, "generic"]]]), at: "t" }).toString() });
const special = `${pre}says "time = light" & points at <the> sun.`;
assert.ok(carriesPrompt(fakeReq(`${pre}holding a lamp.`), `${pre}holding a lamp.`));
assert.ok(!carriesPrompt(fakeReq(`${pre}holding a lamp.`), `${pre}holding a scroll.`));
assert.ok(carriesPrompt(fakeReq(special), special));
console.log("PASS rpc-contract: batchexecute parse, RPC error, contract drift, generation media (image + video) and prompt binding.");
