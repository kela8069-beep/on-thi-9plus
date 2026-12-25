// What two devices do with their differences. Everything is compared by the time of its last change.
// local, base, shared: Map of key to time. base is what this device had after its last sync; without one (first time) nothing is ever deleted.
// take: copy from the shared place. drop: delete here, it was deleted on the other device. send: copy to the shared place. erase: delete there. both: changed on both sides.
export function planSync(local, base, shared) {
  const plan = { take: [], drop: [], send: [], erase: [], both: [] };
  for (const key of new Set([...local.keys(), ...shared.keys()])) {
    const [mine, before, theirs] = [local.get(key), base.get(key), shared.get(key)];
    if (mine === theirs) continue;
    const known = before !== undefined;
    if (theirs === undefined) (known && mine === before ? plan.drop : plan.send).push(key);
    else if (mine === undefined) (known && theirs === before ? plan.erase : plan.take).push(key);
    else if (known && mine === before) plan.take.push(key);
    else if (known && theirs === before) plan.send.push(key);
    else { plan.both.push(key); (theirs > mine ? plan.take : plan.send).push(key); }
  }
  return plan;
}
