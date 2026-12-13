// Illustrated instructions and shared interactions for the short phone layout.
window.MissionKit=(()=>{
  const paths={
    coin:'M12 2a8 10 0 1 0 0 20 8 10 0 1 0 0-20M9 6h6M8 9h8M8 15h8M9 18h6',
    scale:'M12 3v18m-5 0h10M4 6h16M5 6l-4 9h8L5 6m14 0-4 9h8l-4-9M1 15q4 6 8 0m6 0q4 6 8 0',
    target:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 1v6m0 10v6M1 12h6m10 0h6M11 12h2',
    pad:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
    key:'M4 12a5 5 0 1 0 7-7 5 5 0 0 0-7 7m8 0 9 9m-5-5 3-3m0 6 3-3',
    door:'M5 21V10a7 7 0 1 1 14 0v11M3 21h18M14 14h1',
    rings:'M12 2v4M8 6h8v4H8zM5 11h14v4H5zM2 16h20v4H2z',
    hand:'M8 13V4a2 2 0 0 1 4 0v6m0-1h4l4 3v6l-3 4H9l-6-9 2-2 3 2',
    wheel:'M6 7h12v10H6zM9 4l3-3 3 3m-6 16 3 3 3-3M11 10h2v4h-2z',
    lock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4m-4 4v2',
    mirror:'M4 20 20 4M4 11V5h6m10 8v6h-6',
    beam:'M2 16h13V3m-5 8 10 10M2 13l4 3-4 3',
    gem:'M2 9l5-6h10l5 6-10 12L2 9h20M8 9l4 12 4-12-4-6-4 6',
    drop:'M12 2Q6 10 6 14a6 6 0 0 0 12 0Q18 10 12 2ZM9 14q0 3 3 3',
    beaker:'M4 4h16M6 4v16h12V4M7 12h10m-2-4h3m-3 8h3',
    flask:'M8 3h8m-6 0v7l-7 11h18l-7-11V3m-7 12h10',
    page:'M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3',
    route:'M3 19h7V6h11M17 2l4 4-4 4M3 17v4',
    bridge:'M2 18q10-17 20 0M2 10h20M5 8v10M19 8v10',
    boat:'M3 14h18l-4 6H7zM12 14V2l7 9h-7',
    wave:'M1 13h5l2-6 4 13 3-17 3 10h5',
    pin:'M12 22Q4 13 5 9a7 7 0 1 1 14 0q0 5-7 13Zm-2-13a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    check:'M3 12l6 6L21 5',grid:'M3 3h18v18H3ZM9 3v18m6 0V3M3 9h18m0 6H3',
    tile:'M4 4h16v16H4zM12 7l4 5-4 5-4-5z',
    house:'M2 11 12 3l10 8M5 10v11h14V10M10 21v-6h4v6',
    piece:'M3 4h6v9h12v7H3ZM3 13h6v7m6-7v7',
    search:'M16 16l6 6M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M7 10h6m-3-3v6',
    time:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 6v6l5 2',
    fold:'M3 3h18v12l-6 6H3zM15 21v-6h6M6 8h10l-3-3m3 3-3 3',
    ball:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M5 8q4 8 14 8M8 19q7-4 8-14',
    loop:'M5 9l-3-3 3-3M2 6h16q4 0 4 6t-4 6H6m-3 0h1',
    play:'M6 4v16l14-8Z',hex:'M12 2l9 5v10l-9 5-9-5V7Zm0 6 4 4-4 4-4-4z',
    frame:'M2 4h20v16H2zM3 17l6-6 4 4 3-3 5 5M15 8h1',
    sun:'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
    moon:'M20 16A9 9 0 0 1 8 4a9 9 0 1 0 12 12Z',
    stairs:'M3 20v-5h6v-5h6V5h6M3 20h18V5',
    tilt:'M3 17 20 8M8 21l4-8 4 8ZM7 9a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    chain:'M9 11l5-6a4 4 0 1 1 6 6l-4 4M15 13l-5 6a4 4 0 1 1-6-6l4-4m0 7 8-8',
    gear:'M7 4h3V2h4v2h3l3 3-1 3h3v4h-3l1 3-3 3h-3v2h-4v-2H7l-3-3 1-3H2v-4h3L4 7ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    cube:'M12 2l9 5v10l-9 5-9-5V7Zm0 20V12L3 7m9 5 9-5',
    note:'M10 17V5l10-2v12M10 9l10-2M4 18a3 2 0 1 0 6 0 3 2 0 1 0-6 0M14 16a3 2 0 1 0 6 0 3 2 0 1 0-6 0'
  };
  function icon(id){
    return paths[id]?`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id]}"/></svg>`:id;
  }
  function diagram(line){
    // Both icon and caption come solely from the built-in guide definitions.
    return `<div class="cb-examples mk-strip">${line.split('|').map(step=>{
      const space=step.indexOf(' ');
      const symbol=step.slice(0,space),label=step.slice(space+1);
      return `<div><b aria-hidden="true">${icon(symbol)}</b>${label}</div>`;
    }).join('')}</div>`;
  }
  function bindPad(root){
    const board=root.querySelector('.mg-shadow-lab .mg-mt-board,.mg-phb-board,.mg-gv-board,.mg-ga-board');
    if(!board||!root.querySelector('.mg-dpad-key,.mg-ga-paddle')||board.dataset.swipe)return;
    board.dataset.swipe='1';
    window.CoopBoards.bindSwipe(board,dir=>{
      root.querySelector('.mg-dpad-key.'+dir+',[data-ga-dir="'+dir+'"]')?.click();
    });
  }
  return {icon,diagram,bindPad};
})();
