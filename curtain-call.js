const cast = ['皮卡丘', '伊布', '可達鴨', '胖丁'];
const props = ['手杖', '花束', '信封', '鈴鼓'];
const orders = ['0123', '1302', '3210', '2031', '1023', '2310'];
const targets = ['103', '220', '031', '312', '112', '203'];

const cases = targets.map((target, index) => {
  const scenes = [...target].map((_, act) =>
    [...orders[(index + act) % orders.length]].map((actor, spot) => ({
      actor: Number(actor),
      badge: (spot + index + act) % 2 ? '月形' : '星形',
      prop: props[Number(orders[(index + act + 2) % orders.length][spot])],
    }))
  );
  const [first, second, third] = [...target].map(Number);
  const half = (spot) => spot < 2 ? '左半邊' : '右半邊';
  const pair = (act, a, b) => [scenes[act][a].prop, scenes[act][b].prop].sort().join('或');
  return {
    id: 'curtain' + (index + 1),
    scenes,
    answer: scenes.map((scene, act) => scene[Number(target[act])].actor),
    clues: [
      `舞台監督：第一幕的紫色腳印在${half(first)}，第三幕在${half(third)}。`,
      `服裝師：第一幕沾紫的是${scenes[0][first].badge}徽章，第二幕是${scenes[1][second].badge}徽章。`,
      `道具師：紫色指印在第二幕的${pair(1, second, (second + 1) % 4)}上，第三幕則在${pair(2, third, (third + 2) % 4)}上。`,
    ],
  };
});

module.exports = { cast, cases };
