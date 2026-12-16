# Driving model and checks

`src/vehicle.js` uses the Pelagos R player rig, a Rapier chassis and raycast suspension at a fixed 60 Hz, and terrain/deck collision geometry. `src/pelagos-driving.js` applies independently bounded longitudinal and lateral tyre impulses at the actual contacts. Load shifts emerge from the chassis and springs under braking, gas and cornering. Steering uses Ackermann geometry with reduced high-speed travel and more steering authority while sideways; the player must countersteer. The transmission is a simple five-speed model. The electronically moderated handbrake ramps rear brake torque, easing lock at large measured sideslip. It does not teleport, rotate or steer the vehicle. This is a driving prototype, not an engineering-grade vehicle model or a clone of a commercial car.

`src/drive-feedback.js` uses observed slip work and contact position to drive two bounded effects: recycled particle sprites and a ring buffer of tyre-mark segments. The mark length is bounded by measured patch motion and frame interval. Long gaps and vehicle resets cannot join marks. Circling at ordinary load does not create a smoke trail. Sounds are local synth oscillators plus narrowband generated noise; the engine note follows simulated revs and the tyre noise follows actual slip. Neither requires an audio file, a microphone, network access, or a paid service.

## Reproduce

```sh
npm ci
npm run build
node --test --test-concurrency=1 qa/drive-feel.test.mjs tests/race.test.mjs tests/vehicle-bayfront-regression.test.mjs tests/vehicle-bridges.test.mjs tests/vehicle-coverage.test.mjs tests/vehicle-brickell.test.mjs
```

The tests run the unmodified game simulator with different input sequences. They cover throttle sensitivity, contact loads, gear upshift and brake-to-reverse, dry steering, bidirectional drift, recovery after lifting the throttle, a held handbrake, 100ms graphics-frame mark subdivision, zero airborne smoke, and no mark joining across recoveries. Automated geometry or rendering checks are not human playtests. The game may still spin if you apply excessive throttle or steering into a slide; there is no invulnerability or automatic drift mode.

