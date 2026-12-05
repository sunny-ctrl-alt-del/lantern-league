// The kids on the wall do the commentary.
const L = {
  six: ['That one has gone for chai.', 'Somebody check the water tank!', 'Up, up and over the washing.', 'The pigeons have left the building.', 'Tell the next street to duck.'],
  golden: ['The golden one! The whole lane is on the roofs.', 'Gold! Somebody fetch the camera.', 'That lantern has hung there all season. Not any more.'],
  lantern: ['LANTERN! Two extra, and the lane is dancing.', 'Lit it up! Two more on the board.', 'Straight into the lantern. Show-off.'],
  four: ['Nobody is stopping that.', 'Raced past the scooters.', 'Chalk dust on the line. Four.', 'All along the floor and gone.'],
  aunty: ['Aunty has the ball. Aunty is keeping the ball.', 'You hit WHOSE balcony? Out, and run.', 'She has been waiting for this all evening.'],
  bowled: ['Bricks and all! Bowled him.', 'Through the gate and into the stumps.', 'That knocked the tape off the stumps.'],
  caught: ['Safe as a biscuit tin. Caught!', 'Held on to it. Off you go.', 'Straight down the throat.'],
  runout: ['Never a run there. Short of the crease!', 'Sent back, too late.', 'Dozing between the wickets.'],
  drop: ['Butterfingers!', 'In and out. He will hear about that.', 'Wet hands, big groan.'],
  dot: ['Nothing doing.', 'Good ball, that.', 'Straight to the fielder.', 'The kid on the wall yawns.'],
  leave: ['Left alone.', 'Through to the keeper.', 'No shot offered.'],
  single: ['Quick feet, one run.', 'They pinch one.', 'Just a single.'],
  two: ['Good running, back for more.', 'Pushed hard and made it.'],
  wide: ['Wide. Even Aunty saw that.', 'Nowhere near it. Wide.'],
  noball: ['Over the line! Free hit coming.', 'No-ball. The next one is free.'],
  play: ['Swing and a miss!', 'Fresh air only.', 'Beaten all ends up.'],
  window: ['Somebody’s TV just went quiet.', 'Glass everywhere. New ball, please.', 'Straight into the front room. The aunty there is not amused.', 'That window was open. It is now very open.'],
  clock: ['The clock tower strikes six!', 'Bong. Bong. Bong… six of them.', 'Rang the bell on the clock tower!'],
  sea: ['Splash! The fishermen keep that one.', 'Into the harbour. Somebody find a net.', 'Six, and wet.'],
  train: ['On the roof of the night local!', 'That ball is going to the next station.', 'Six, and it caught the train.'],
  lost: ['Gone. Into the next street.', 'That ball has left the neighbourhood.'],
  near: ['Inches from Aunty’s balcony!', 'Aunty saw that. Aunty is reaching for the rolling pin.', 'Close. Very close. She is watching.'],
  read: ['They have read that shot. Try another way.', 'Same shot again? The bowler is waiting for it.', 'The field has moved for that one. Mix it up.'],
  sledge: ['“Arre, is that a bat or a broom?”', '“Keep swinging, the breeze is nice.”', '“My grandmother plays that ball.”', '“Watch the ball. It is the round thing.”', '“Shall we get you a chair?”'],
  early: ['Coach: a touch early. Wait for the rings to meet.', 'Coach: too quick. Let the ball come to you.'],
  late: ['Coach: a fraction late. Start the swing as the ring closes.', 'Coach: late on it. Watch the small ring.'],
  dirtip: ['Coach: aim with the arrows. No aim means straight back.', 'Coach: the green wedge shows where this ball wants to go.'],
  hattrick: ['Hat-trick ball! Everybody in close.', 'Two in two. The whole lane is on its feet.'],
  perfectover: ['Six perfect swings. The kids on the wall are bowing.', 'A perfect over. Somebody frame that.'],
  powercut: ['Power cut! The generator coughs back to life.', 'Lights out… and back. Somebody kick the generator.'],
  dog: ['Stray dog on the field! He is not interested in the ball.', 'A dog trots across. Play waits. Nobody argues with the dog.'],
};
const last = {};
export function caption(key) {
  const list = L[key]; if (!list) return '';
  let i = Math.floor(Math.random() * list.length);
  if (i === last[key]) i = (i + 1) % list.length;
  last[key] = i;
  return list[i];
}
