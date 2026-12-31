import assert from "node:assert/strict";
import test from "node:test";

const { default: createCountdown } = await import(new URL("../../src/app/countdown.ts", import.meta.url).href);

// A countdown on a clock moved by hand (ms), so every test is exact.
const countdown = (seconds) => {
  let time = 5000;
  const clock = createCountdown(seconds, () => time);
  return { clock, wait: (ms) => (time += ms) };
};

test("it is full until it starts, however long that takes", () => {
  const { clock, wait } = countdown(15);
  wait(12000); // the voice reads the clue
  assert.equal(clock.left(), 15);
  clock.start();
  wait(1000);
  assert.equal(clock.left(), 14);
});

test("a page busy for 2 s costs 2 s", () => {
  const { clock, wait } = countdown(60);
  clock.start();
  for (let i = 0; i < 100; i++) {
    wait(10);
    assert.equal(clock.expire(), false);
  }
  wait(2000); // no callback at all
  assert.equal(clock.expire(), false);
  assert.equal(clock.left(), 57);
});

test("late callbacks don't slow it down", () => {
  const { clock, wait } = countdown(180);
  clock.start();
  let looks = 0;
  do {
    wait(15.6); // asked for every 10 ms
    looks++;
  } while (!clock.expire());
  assert.equal(looks, Math.ceil(180000 / 15.6));
});

test("a pause takes no time and gives none", () => {
  const { clock, wait } = countdown(60);
  clock.start();
  for (let i = 0; i < 50; i++) {
    wait(130);
    clock.stop();
    wait(60000);
    assert.equal(clock.expire(), false);
    clock.start();
  }
  assert.equal(clock.left(), 60 - 50 * 0.13);
});

test("pausing or starting twice changes nothing", () => {
  const { clock, wait } = countdown(60);
  clock.start();
  wait(3000);
  clock.start();
  wait(1000);
  clock.stop();
  wait(5000);
  clock.stop();
  assert.equal(clock.left(), 56);
});

test("it never shows less than 0 and times out once", () => {
  const { clock, wait } = countdown(1);
  clock.start();
  wait(999);
  assert.equal(clock.expire(), false);
  wait(5000);
  assert.equal(clock.left(), 0);
  assert.deepEqual([clock.expire(), clock.expire()], [true, false]);
  clock.start(); // over: nothing starts it again
  wait(1000);
  assert.equal(clock.left(), 0);
  assert.equal(clock.expire(), false);
});

test("an answer in time closes it: no time out after, and the time stays", () => {
  const { clock, wait } = countdown(60);
  clock.start();
  wait(59999);
  assert.equal(clock.isUp(), false);
  assert.equal(clock.close(), true);
  wait(1000);
  assert.equal(clock.left(), 0.001);
  assert.equal(clock.expire(), false);
  assert.equal(clock.close(), false); // nor a second answer
});

test("an answer after the end is late, even before the time out is announced", () => {
  const { clock, wait } = countdown(60);
  clock.start();
  wait(59000);
  wait(2000); // the page was busy, and the answer's click is handled first
  assert.equal(clock.isUp(), true);
  assert.equal(clock.close(), false);
  assert.equal(clock.expire(), true);
});

test("an answer counts before the clock starts and while it is stopped", () => {
  const reading = countdown(15).clock;
  assert.equal(reading.close(), true);
  assert.equal(reading.left(), 15);
  const { clock, wait } = countdown(15);
  clock.start();
  wait(4000);
  clock.stop(); // "¡Ya lo sé!"
  wait(30000);
  assert.equal(clock.close(), true);
  assert.equal(clock.left(), 11);
});

test("an answer to be judged stops it in time, or nothing can judge it", () => {
  const { clock, wait } = countdown(15);
  clock.start();
  wait(14998);
  assert.equal(clock.isUp(), false);
  clock.stop(); // in the click itself
  wait(5000);
  assert.equal(clock.close(), true);
  // Stopped a render later, with the time gone: neither ending is left.
  const late = countdown(15);
  late.clock.start();
  late.wait(14998);
  assert.equal(late.clock.isUp(), false);
  late.wait(5);
  late.clock.stop();
  assert.deepEqual([late.clock.close(), late.clock.expire()], [false, false]);
});

test("time that runs out just before a pause waits for the resume", () => {
  const { clock, wait } = countdown(15);
  clock.start();
  wait(16000);
  clock.stop();
  wait(60000);
  assert.equal(clock.expire(), false);
  clock.start();
  assert.equal(clock.expire(), true);
});
