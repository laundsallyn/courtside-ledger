const sets = {
  chrome25: ['2025–26 Topps Chrome', '2025-12-18', '2025-topps-chrome'],
  update25: ['2025–26 Topps Chrome Update', '2026-08-06', '2025-topps-chrome-update'],
  flagship25: ['2025–26 Topps Basketball', '2025-10-23', '2025-topps'],
  flagship26: ['2026–27 Topps Flagship', '2026-10-22', '2026-topps-flagship'],
  chrome23: ['2023–24 Topps Chrome', '2024-08-28', '2023-topps-chrome']
};
export const teams = {
  ATL:'老鹰', BOS:'凯尔特人', BKN:'篮网', CHA:'黄蜂', CHI:'公牛', CLE:'骑士', DAL:'独行侠', DEN:'掘金', DET:'活塞',
  GSW:'勇士', HOU:'火箭', IND:'步行者', LAC:'快船', LAL:'湖人', MEM:'灰熊', MIA:'热火', MIL:'雄鹿', MIN:'森林狼',
  NOP:'鹈鹕', NYK:'尼克斯', OKC:'雷霆', ORL:'魔术', PHI:'76人', PHX:'太阳', POR:'开拓者', SAC:'国王',
  SAS:'马刺', TOR:'猛龙', UTA:'爵士', WAS:'奇才', SEA:'超音速', NJN:'新泽西篮网', VAN:'温哥华灰熊', WSB:'华盛顿子弹', NOH:'新奥尔良黄蜂', CHH:'夏洛特黄蜂'
};
const players = {
  cooper: ['Cooper Flagg', '库珀·弗拉格', 'DAL'],
  victor: ['Victor Wembanyama', '维克托·文班亚马', 'SAS'],
  steph: ['Stephen Curry', '斯蒂芬·库里', 'GSW'],
  lebron: ['LeBron James', '勒布朗·詹姆斯', 'LAL'],
  dylan: ['Dylan Harper', '迪伦·哈珀', 'SAS'],
  vj: ['VJ Edgecombe', 'VJ·埃奇库姆', 'PHI'],
  kon: ['Kon Knueppel', '康·克尼佩尔', 'CHA'],
  hansen: ['Yang Hansen', '杨瀚森', 'POR']
};
const samples = [
  ['chrome25','cooper','251','RayWave Refractor',true,'fpvy7hgxdnmttssj','cooper-flagg-raywave-refractor-251',12450,7],
  ['chrome25','victor','221','Refractor',false,'wztemnw3weqt4424','victor-wembanyama-refractor-221',6435,5],
  ['chrome25','steph','201','Refractor',false,'n47hl7uhbqaknpdc','stephen-curry-refractor-201',7230,-4],
  ['chrome25','lebron','127','Refractor',false,'kda3tcpsvfzbfzb3','lebron-james-refractor-127',6890,3],
  ['chrome25','dylan','252','X-Fractor',true,'5rj2ujrruy7je42m','dylan-harper-x-fractor-252',4520,-5],
  ['chrome25','vj','253','Refractor',true,'4cf4rvupkx6jyh4i','vj-edgecombe-refractor-253',3860,8],
  ['chrome25','kon','254','Base',true,'m2bhlcxurgvayppw','kon-knueppel-254',275,-5],
  ['flagship25','cooper','RTS-1','Rise to Stardom',true,'qy3l2z37htnndc5f','cooper-flagg-rts-1',710,3,'2025-topps-rise-to-stardom'],
  ['flagship25','hansen','RTS-16','Rise to Stardom',true,'corroiqbmlftaaeoypee','yang-hansen-rts-16',210,-3,'2025-topps-rise-to-stardom'],
  ['update25','cooper','151','Refractor',true,'6bopl7usn3netlcn','cooper-flagg-refractor-151',9680,7],
  ['update25','victor','22','Refractor',false,'6dm2x7gv3abu6mp6','victor-wembanyama-refractor-22',4630,3],
  ['flagship26','lebron','57','SP',false,'corriud2lpi7wbyizvvx','lebron-james-sp-57',41890,8,undefined,'PHI'],
  ['flagship26','cooper','157','Base',false,'hbo525dxw4rdc2ct','cooper-flagg-157',215,-5],
  ['chrome23','victor','1','Base',true,'77fqaaxzudmmousy','victor-wembanyama-1',4075,-2]
];
export const demoCards = samples.map((row, rank) => {
  const [productId, playerId, number, parallel, rookie, photo, slug, price, trend, subset, cardTeam] = row;
  const [product, releaseDate, productSlug] = sets[productId];
  const [player, playerZh, teamCode] = players[playerId];
  const team = cardTeam || teamCode;
  return {
    id:'demo-' + (rank + 1), productId, product, releaseDate, playerId, player, playerZh,
    team, teamName:teams[team], name:player + (parallel==='Base' ? '' : ' ['+parallel+']'),
    number, parallel, rookie, image:photo ? 'https://storage.googleapis.com/images.pricecharting.com/'+photo+'/1600.jpg' : null,
    sourceUrl:'https://www.sportscardspro.com/game/basketball-cards-'+(subset || productSlug)+'/'+slug,
    price, trend, rank
  };
});
