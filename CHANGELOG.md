# [1.95.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.94.0...v1.95.0) (2026-12-31)


### Bug Fixes

* **tasks:** accept upstream questPool gates like globalVariable gates ([#2022](https://github.com/tarkovtracker-org/TarkovTracker/issues/2022)) ([ec174a1](https://github.com/tarkovtracker-org/TarkovTracker/commit/ec174a1f791c1f2374d4be3d0b826cf654091b54))
* **ui:** align card header tile with divider and drop accent colour ([#1915](https://github.com/tarkovtracker-org/TarkovTracker/issues/1915)) ([8e66874](https://github.com/tarkovtracker-org/TarkovTracker/commit/8e6687423e982dc35804e714e137dced0d76ce38))
* **a11y:** avoid duplicate context menu labels for image icons ([#2001](https://github.com/tarkovtracker-org/TarkovTracker/issues/2001)) ([7b95b27](https://github.com/tarkovtracker-org/TarkovTracker/commit/7b95b27586d655bd473297184b70b29b891a4a6a))
* **catalog:** bind seasonal perk corrections to validated live season ID ([#1932](https://github.com/tarkovtracker-org/TarkovTracker/issues/1932)) ([3d20fc4](https://github.com/tarkovtracker-org/TarkovTracker/commit/3d20fc41ba86e32b242c3b2c8bb5b901ce500e3a))
* **precompute:** build each release from one version of the game data ([#1988](https://github.com/tarkovtracker-org/TarkovTracker/issues/1988)) ([32ecd5f](https://github.com/tarkovtracker-org/TarkovTracker/commit/32ecd5fe90c1a8b37b2903a074ad81527b435b76))
* **maps:** cancel stale popup retries and require both GPS coordinates ([#1973](https://github.com/tarkovtracker-org/TarkovTracker/issues/1973)) ([c6a1bb3](https://github.com/tarkovtracker-org/TarkovTracker/commit/c6a1bb305a08bd34440c54620676bcaa92a7f6dc))
* **maps:** clarify that position updates only from new screenshots ([#1935](https://github.com/tarkovtracker-org/TarkovTracker/issues/1935)) ([7da0f5f](https://github.com/tarkovtracker-org/TarkovTracker/commit/7da0f5f8741cd911232d1b510a25d42dcbde37cd))
* **storyline:** clarify tracking coverage ([#1891](https://github.com/tarkovtracker-org/TarkovTracker/issues/1891)) ([3decf0b](https://github.com/tarkovtracker-org/TarkovTracker/commit/3decf0b247bded6dd617ebafaeda3a441209d686))
* **storyline,profile:** fix route-focus races, blocked next steps, sync account styling, and duplicate timeline objectives ([#2019](https://github.com/tarkovtracker-org/TarkovTracker/issues/2019)) ([ada05e0](https://github.com/tarkovtracker-org/TarkovTracker/commit/ada05e0a7b32fbc7e8545b9a66eaca3823d0f33d))
* **maps:** group overlapping quest objective markers ([#1895](https://github.com/tarkovtracker-org/TarkovTracker/issues/1895)) ([dc84aca](https://github.com/tarkovtracker-org/TarkovTracker/commit/dc84aca60a54fe639f412c99947a74df93afe08e))
* **ui:** harden deep-link highlight cleanup, infinite-scroll failure handling, and focus trap visibility ([#2003](https://github.com/tarkovtracker-org/TarkovTracker/issues/2003)) ([39247a7](https://github.com/tarkovtracker-org/TarkovTracker/commit/39247a730219f622105c53a5f315e3a0da6607e0))
* **progress:** harden grouped count adjustments, profile parsing, local datetime inputs, and trader rep rounding ([#2012](https://github.com/tarkovtracker-org/TarkovTracker/issues/2012)) ([301e7ab](https://github.com/tarkovtracker-org/TarkovTracker/commit/301e7ab4a7456e6b6f0a78483e4ec9738be5535a))
* **shell:** keep app bar controls on screen at desktop widths ([#1930](https://github.com/tarkovtracker-org/TarkovTracker/issues/1930)) ([972fb8d](https://github.com/tarkovtracker-org/TarkovTracker/commit/972fb8d6729dfe67bd6b217c9a8fddc8fba6fad8))
* **progress:** keep earlier-season progress out of the next season ([#1933](https://github.com/tarkovtracker-org/TarkovTracker/issues/1933)) ([f7320de](https://github.com/tarkovtracker-org/TarkovTracker/commit/f7320deab291c771aa461fa3dae20be87c02f5ad))
* **progress:** keep edits made during the initial cloud load ([#1951](https://github.com/tarkovtracker-org/TarkovTracker/issues/1951)) ([3792856](https://github.com/tarkovtracker-org/TarkovTracker/commit/379285629af302ca721b94b21ad0c3ceb6aae03c))
* **tasks:** keep item names readable in narrow objective rows ([#1985](https://github.com/tarkovtracker-org/TarkovTracker/issues/1985)) ([1d44bbf](https://github.com/tarkovtracker-org/TarkovTracker/commit/1d44bbfbdd483eb42ebab82245b44297f7cd94ec))
* **a11y:** keep keyboard focus, quiet loading alerts and respect reduced motion ([#1987](https://github.com/tarkovtracker-org/TarkovTracker/issues/1987)) ([7fb2d35](https://github.com/tarkovtracker-org/TarkovTracker/commit/7fb2d35a1dda7110ef907b5afdc186500b2e8063))
* **maps:** keep panning while another key for the same direction is held ([#1990](https://github.com/tarkovtracker-org/TarkovTracker/issues/1990)) ([409c1a2](https://github.com/tarkovtracker-org/TarkovTracker/commit/409c1a22dff46d92ee2b0708aa65223375470e5e))
* **storyline:** keep saved Boreas marks through the repair kit change ([#1924](https://github.com/tarkovtracker-org/TarkovTracker/issues/1924)) ([061ac2f](https://github.com/tarkovtracker-org/TarkovTracker/commit/061ac2f183d2101cbc36289e9a8d00117a3cc98a))
* **settings:** keep the drawer open when a child control or IME handles Escape ([#1999](https://github.com/tarkovtracker-org/TarkovTracker/issues/1999)) ([2886b18](https://github.com/tarkovtracker-org/TarkovTracker/commit/2886b18ea3acc1424314914a526338e5edc85f29))
* **tasks:** make hidden team quests and map objectives recoverable ([#1892](https://github.com/tarkovtracker-org/TarkovTracker/issues/1892)) ([cbe263f](https://github.com/tarkovtracker-org/TarkovTracker/commit/cbe263f9e24ea352855c9110cdb8c782183aab5f))
* **search:** match ammo calibers written with x or × ([#2002](https://github.com/tarkovtracker-org/TarkovTracker/issues/2002)) ([6fe5216](https://github.com/tarkovtracker-org/TarkovTracker/commit/6fe52160f5cc85d15cbdb3aff530c6cb9feb7c85))
* **theme:** meet contrast minimums for focus rings and dark links ([#1914](https://github.com/tarkovtracker-org/TarkovTracker/issues/1914)) ([bc76025](https://github.com/tarkovtracker-org/TarkovTracker/commit/bc7602567cff25640113ca368bbf12da7d03467e))
* **maps:** open objective jumps when the map has drawn them ([#1975](https://github.com/tarkovtracker-org/TarkovTracker/issues/1975)) ([b465b7e](https://github.com/tarkovtracker-org/TarkovTracker/commit/b465b7ec32c26dfaf17e411b680209a57263c65b))
* **maps:** open the detected raid map on screenshot ([#1894](https://github.com/tarkovtracker-org/TarkovTracker/issues/1894)) ([9dd0a27](https://github.com/tarkovtracker-org/TarkovTracker/commit/9dd0a27144863e84ec941ef14c8847146ecb9b26))
* **context-menu:** preserve focus on controls clicked outside the menu ([#2000](https://github.com/tarkovtracker-org/TarkovTracker/issues/2000)) ([68d7cde](https://github.com/tarkovtracker-org/TarkovTracker/commit/68d7cdee05e2c7332d6deb39458061c04ffc5c6a))
* **omnibar:** prevent queued and stale search jumps after edits ([#1986](https://github.com/tarkovtracker-org/TarkovTracker/issues/1986)) ([9ab1308](https://github.com/tarkovtracker-org/TarkovTracker/commit/9ab13087d30ae1ec607b2172df66dc6cbf4931c8))
* **ui:** raise task card metadata to 12px and fix contrast gaps ([#1927](https://github.com/tarkovtracker-org/TarkovTracker/issues/1927)) ([f88972e](https://github.com/tarkovtracker-org/TarkovTracker/commit/f88972e68fe764582b54df574b4b61c3739ce168))
* **profile:** refresh weekly completions and stabilize progress coverage ([#1893](https://github.com/tarkovtracker-org/TarkovTracker/issues/1893)) ([638fbef](https://github.com/tarkovtracker-org/TarkovTracker/commit/638fbefa0a6370c73b001ba02ab7b40d6580bd78))
* **maps:** reject HTML strings in Leaflet content ([#1960](https://github.com/tarkovtracker-org/TarkovTracker/issues/1960)) ([66e66ad](https://github.com/tarkovtracker-org/TarkovTracker/commit/66e66ade985ed0bbbe2ae72bf1731c96b0aa2244))
* **dev:** remove duplicated auto-import warnings and speed up local first load ([#1939](https://github.com/tarkovtracker-org/TarkovTracker/issues/1939)) ([323e08f](https://github.com/tarkovtracker-org/TarkovTracker/commit/323e08f4a9d820df71bdb15ec2f47b7e17bc74e6))
* **dashboard:** respect task visibility in needed item totals ([#1911](https://github.com/tarkovtracker-org/TarkovTracker/issues/1911)) ([8ca67f0](https://github.com/tarkovtracker-org/TarkovTracker/commit/8ca67f0108bdf89e62aa5920052532afa511c176))
* **clipboard:** restore keyboard focus after fallback copy ([#1998](https://github.com/tarkovtracker-org/TarkovTracker/issues/1998)) ([41ff5a7](https://github.com/tarkovtracker-org/TarkovTracker/commit/41ff5a7b7d7e34ca179f12ccf1e8fb78b0bccb7e))
* **precompute:** retry transient neutral overlay failures ([#1981](https://github.com/tarkovtracker-org/TarkovTracker/issues/1981)) ([5095303](https://github.com/tarkovtracker-org/TarkovTracker/commit/509530354f6d0a688415d563e32d743fa05b69ec))
* **search:** scope pending search text to the originating page ([#1992](https://github.com/tarkovtracker-org/TarkovTracker/issues/1992)) ([98c3a59](https://github.com/tarkovtracker-org/TarkovTracker/commit/98c3a59340078f1cda463efd2529cafb85abff42))
* **seasonal:** set the Season 2 start so logs import again ([#1953](https://github.com/tarkovtracker-org/TarkovTracker/issues/1953)) ([eee88d7](https://github.com/tarkovtracker-org/TarkovTracker/commit/eee88d75b5596626b97cb97a6dd8468261a75846))
* **maps:** show squad totals and each player's share in the item list ([#1967](https://github.com/tarkovtracker-org/TarkovTracker/issues/1967)) ([4fbb2d3](https://github.com/tarkovtracker-org/TarkovTracker/commit/4fbb2d30f693e3e827666e7ee539dabf0f865394))
* **tasks:** show untagged Lightkeeper quests opened from a link ([#1928](https://github.com/tarkovtracker-org/TarkovTracker/issues/1928)) ([8a9ce00](https://github.com/tarkovtracker-org/TarkovTracker/commit/8a9ce00faac98d9951d3e99ce29bf364f3ad335b))
* **maps:** show when timed extracts open and the raid time left ([#1966](https://github.com/tarkovtracker-org/TarkovTracker/issues/1966)) ([75196a3](https://github.com/tarkovtracker-org/TarkovTracker/commit/75196a353abe5a46470652d632a523ea90bea5c9))
* **maps:** shrink extract labels and pins and keep quest markers clickable ([#1971](https://github.com/tarkovtracker-org/TarkovTracker/issues/1971)) ([e79ade4](https://github.com/tarkovtracker-org/TarkovTracker/commit/e79ade452ba31f6b7179729c6f17b4869fb37e9c))
* **keybinds:** skip deferred shortcut registration after unmount ([#1989](https://github.com/tarkovtracker-org/TarkovTracker/issues/1989)) ([c4811b1](https://github.com/tarkovtracker-org/TarkovTracker/commit/c4811b1d1437164c44b5e2354da3bb7e22608472))
* **i18n:** sort task and needed-item lists using the active app locale ([#2013](https://github.com/tarkovtracker-org/TarkovTracker/issues/2013)) ([224d986](https://github.com/tarkovtracker-org/TarkovTracker/commit/224d98628517f04425fcc5f0a52cc6c001ba2753))
* **hideout:** use effective trader standing for prerequisites ([#1889](https://github.com/tarkovtracker-org/TarkovTracker/issues/1889)) ([e79cf8b](https://github.com/tarkovtracker-org/TarkovTracker/commit/e79cf8be919a72326122fc84e67ef781196b1680))
* **ui:** use the blue Season 2 badge for Seasonal PvP ([#2008](https://github.com/tarkovtracker-org/TarkovTracker/issues/2008)) ([69dca13](https://github.com/tarkovtracker-org/TarkovTracker/commit/69dca13ac007108554d658b8649ed4c2967524d7))
* **tasks:** version availability probes by evaluator build ([#1890](https://github.com/tarkovtracker-org/TarkovTracker/issues/1890)) ([594edd7](https://github.com/tarkovtracker-org/TarkovTracker/commit/594edd7a08656a13c447b9bbcb2cfe71dda75d31))


### Features

* **hideout:** add alphabetical station sorting ([#1888](https://github.com/tarkovtracker-org/TarkovTracker/issues/1888)) ([aa8a05a](https://github.com/tarkovtracker-org/TarkovTracker/commit/aa8a05a8ecd560fe6f9b956d992b77a70b1e02e5))
* **tasks:** add Lightkeeper routes, accessible quest inspection and horizontal graph layout ([#1912](https://github.com/tarkovtracker-org/TarkovTracker/issues/1912)) ([dbd2f1b](https://github.com/tarkovtracker-org/TarkovTracker/commit/dbd2f1bef10ec65fce42c97b175d986bdadd73ce))
* **api:** add mode-scoped market price, barter and craft snapshot ([#1923](https://github.com/tarkovtracker-org/TarkovTracker/issues/1923)) ([14654d7](https://github.com/tarkovtracker-org/TarkovTracker/commit/14654d7bf49ea3f9eb0a5264bc54a708eda4828a))
* **maps:** add opt-in hazard, switch and locked door layers ([#1926](https://github.com/tarkovtracker-org/TarkovTracker/issues/1926)) ([fb78a47](https://github.com/tarkovtracker-org/TarkovTracker/commit/fb78a4786145cdb09b0b6e9b05418f7e4f4de860))
* **maps:** add optional floor-aware Landmarks from tarkov.dev ([#1937](https://github.com/tarkovtracker-org/TarkovTracker/issues/1937)) ([b55233b](https://github.com/tarkovtracker-org/TarkovTracker/commit/b55233b237aa126a4e94a1222de7b1945191d492))
* **dashboard:** add Season 2 update countdown strip ([#1931](https://github.com/tarkovtracker-org/TarkovTracker/issues/1931)) ([7d99214](https://github.com/tarkovtracker-org/TarkovTracker/commit/7d992147603cbfe908dd4593b14c44e27a4436aa))
* **maps:** add solo and squad best-map recommender ([#1929](https://github.com/tarkovtracker-org/TarkovTracker/issues/1929)) ([e276021](https://github.com/tarkovtracker-org/TarkovTracker/commit/e276021e5300f6c865125ba7afac96cd646e0ae9))
* **db:** advance the active season to Season 2 ([#1945](https://github.com/tarkovtracker-org/TarkovTracker/issues/1945)) ([7a7f8a6](https://github.com/tarkovtracker-org/TarkovTracker/commit/7a7f8a67a0267956bf646950ebb920bdfc6af18b))
* **dashboard:** compact the layout around Up next ([#1938](https://github.com/tarkovtracker-org/TarkovTracker/issues/1938)) ([94542c2](https://github.com/tarkovtracker-org/TarkovTracker/commit/94542c2d393479ea39b246b4c6b2fea8696703f6))
* **seasonal:** enable Season 2 tracking ([#1947](https://github.com/tarkovtracker-org/TarkovTracker/issues/1947)) ([eeb5d5f](https://github.com/tarkovtracker-org/TarkovTracker/commit/eeb5d5f0e96759d7d532b9ce8b24bbc4f85c4eb2))
* **seasonal:** import in-game modifiers from Tarkov.dev ([#1969](https://github.com/tarkovtracker-org/TarkovTracker/issues/1969)) ([ecda73d](https://github.com/tarkovtracker-org/TarkovTracker/commit/ecda73d227ee597f009ec4674b087b68ead7e224))
* **tasks:** make trader loyalty level sections collapsible ([#1934](https://github.com/tarkovtracker-org/TarkovTracker/issues/1934)) ([d09ec45](https://github.com/tarkovtracker-org/TarkovTracker/commit/d09ec45be70ebc6e01d0b4c743760f600065788e))
* **maps:** mark Cultist hours on the map raid clock ([#1925](https://github.com/tarkovtracker-org/TarkovTracker/issues/1925)) ([4c6f89f](https://github.com/tarkovtracker-org/TarkovTracker/commit/4c6f89fce8fbbf10167381a29051065aa66687b0))
* **footer:** recognize open source contributors ([#1919](https://github.com/tarkovtracker-org/TarkovTracker/issues/1919)) ([4339f8d](https://github.com/tarkovtracker-org/TarkovTracker/commit/4339f8d3f202ae4ff2331a9d8850488b44efe010))
* **seasonal-modifiers:** redesign the planner as a perk gallery ([#1941](https://github.com/tarkovtracker-org/TarkovTracker/issues/1941)) ([4bff1c2](https://github.com/tarkovtracker-org/TarkovTracker/commit/4bff1c281e3ff7ed0ecf6490932b00f148999af3))
* **drawer:** redesign the sidebar around one profile menu ([#1972](https://github.com/tarkovtracker-org/TarkovTracker/issues/1972)) ([1062893](https://github.com/tarkovtracker-org/TarkovTracker/commit/1062893dd919723889077946fe3316a6f437fac9))
* **db:** reopen Seasonal tracking for Season 2 ([#1946](https://github.com/tarkovtracker-org/TarkovTracker/issues/1946)) ([3188cb9](https://github.com/tarkovtracker-org/TarkovTracker/commit/3188cb94e70a2c5f66362e305d48c67ea98de699))
* **db:** return today's API usage with token authentication ([#1980](https://github.com/tarkovtracker-org/TarkovTracker/issues/1980)) ([67843ea](https://github.com/tarkovtracker-org/TarkovTracker/commit/67843ea6e51f233edff706702a30a3d57cb0092b))
* **edge:** route selected Pages IP limits through a private native limiter ([#1904](https://github.com/tarkovtracker-org/TarkovTracker/issues/1904)) ([ae4939a](https://github.com/tarkovtracker-org/TarkovTracker/commit/ae4939af9bf4e3f5b7b093bec313181a27782660))
* **resources:** search the ammo chart by round name ([#1970](https://github.com/tarkovtracker-org/TarkovTracker/issues/1970)) ([8429fa3](https://github.com/tarkovtracker-org/TarkovTracker/commit/8429fa3eb0c004e3dbd4a178f5cff0a7e18a61a7))
* **maps:** show and clear the active floor filter in the floor picker ([#1977](https://github.com/tarkovtracker-org/TarkovTracker/issues/1977)) ([4b76004](https://github.com/tarkovtracker-org/TarkovTracker/commit/4b76004138f970e9fc84b577744e639355993212))
* **ui:** show S2 Untarnished across seasonal mode selectors ([#2010](https://github.com/tarkovtracker-org/TarkovTracker/issues/2010)) ([25b781c](https://github.com/tarkovtracker-org/TarkovTracker/commit/25b781c62bc88835350c31740b6e9a8954bc6d50))
* **drawer:** show Seasonal as unavailable until the new season is live ([#1943](https://github.com/tarkovtracker-org/TarkovTracker/issues/1943)) ([d08be15](https://github.com/tarkovtracker-org/TarkovTracker/commit/d08be1533c16c4ee9c01abd6fe4648bf9d1aea66))
* **maps:** show The Lab and The Lab (Dark) as one map ([#1965](https://github.com/tarkovtracker-org/TarkovTracker/issues/1965)) ([18ad648](https://github.com/tarkovtracker-org/TarkovTracker/commit/18ad648422a722a6e53ac9066331c6603795d402))
* **seasonal:** show the Season 2 countdown in every game mode ([#1956](https://github.com/tarkovtracker-org/TarkovTracker/issues/1956)) ([be8b013](https://github.com/tarkovtracker-org/TarkovTracker/commit/be8b013a42157a653949af9ae450c2ad7a7cc2e9))
* **seasonal:** show the Season 2 data notice on every page ([#1954](https://github.com/tarkovtracker-org/TarkovTracker/issues/1954)) ([65f6cfa](https://github.com/tarkovtracker-org/TarkovTracker/commit/65f6cfa816c9e5f19136c80946f038472bd5030d))
* **maps:** show what each squad member still needs to bring ([#1962](https://github.com/tarkovtracker-org/TarkovTracker/issues/1962)) ([d8b7815](https://github.com/tarkovtracker-org/TarkovTracker/commit/d8b7815e0e956294e97e0f0d5539f44cc424ae73))
* **maps:** support skill extract rules and hide other-mode extracts ([#1957](https://github.com/tarkovtracker-org/TarkovTracker/issues/1957)) ([661619f](https://github.com/tarkovtracker-org/TarkovTracker/commit/661619fc6254bddf0eb79efa56a1749634b12a0c))
* **tasks:** surface admin-only invalid quest diagnostics ([#1918](https://github.com/tarkovtracker-org/TarkovTracker/issues/1918)) ([cc6f553](https://github.com/tarkovtracker-org/TarkovTracker/commit/cc6f55399ce61c628f2148bd9ec3b95054f1e93d))
* **seasonal:** use the live Season 2 modifier catalog ([#1955](https://github.com/tarkovtracker-org/TarkovTracker/issues/1955)) ([bddf07b](https://github.com/tarkovtracker-org/TarkovTracker/commit/bddf07b8c7cd6c9b383f08619dc3eed7c6b09e6c))


### Performance Improvements

* **sync:** avoid redundant progress downloads on return and reconnect ([#2007](https://github.com/tarkovtracker-org/TarkovTracker/issues/2007)) ([97bb34d](https://github.com/tarkovtracker-org/TarkovTracker/commit/97bb34db531e1530827c194a7de0ceb58c6053ee))
* **api:** read mode-scoped team progress in one snapshot ([#1907](https://github.com/tarkovtracker-org/TarkovTracker/issues/1907)) ([0ccf602](https://github.com/tarkovtracker-org/TarkovTracker/commit/0ccf6024c6b6126a5eb5e923e5ce4c10b75b6d0d))
* **api:** read token and effective tier in one service-role call ([#1906](https://github.com/tarkovtracker-org/TarkovTracker/issues/1906)) ([d45d935](https://github.com/tarkovtracker-org/TarkovTracker/commit/d45d935fd54b92db17833b8cb3daf2ae51afb907))
* **pages:** reserve secondary rate checks for signed-in profiles and name misses ([#1876](https://github.com/tarkovtracker-org/TarkovTracker/issues/1876)) ([7ff027a](https://github.com/tarkovtracker-org/TarkovTracker/commit/7ff027a25fe629d9a707a1392c77b1cfc17979de))
* **theme:** stop winter snow from saturating the CPU on maps ([#1936](https://github.com/tarkovtracker-org/TarkovTracker/issues/1936)) ([a4b8ff6](https://github.com/tarkovtracker-org/TarkovTracker/commit/a4b8ff6049708e93329c4bca91f010841d4ff582))
* **supporter:** subscribe only while supporter or settings pages are mounted ([#1905](https://github.com/tarkovtracker-org/TarkovTracker/issues/1905)) ([a387ef7](https://github.com/tarkovtracker-org/TarkovTracker/commit/a387ef7048217f9a420b698e620ef4849281dde0))

# [1.94.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.93.0...v1.94.0) (2026-12-20)


### Bug Fixes

* **profile:** align activity charts to local calendar days ([#1877](https://github.com/tarkovtracker-org/TarkovTracker/issues/1877)) ([5e4fda5](https://github.com/tarkovtracker-org/TarkovTracker/commit/5e4fda51d2b6580dbfc0fd2e216d8c2fd11d14c2))
* **settings:** block tarkov.dev preview refetch while an import is saving ([#1809](https://github.com/tarkovtracker-org/TarkovTracker/issues/1809)) ([0d5dcae](https://github.com/tarkovtracker-org/TarkovTracker/commit/0d5dcae78cc4acb2eebe3d9670afafef86f4704b))
* **ui:** clarify dashboard loading and fit tracker controls on phones ([#1771](https://github.com/tarkovtracker-org/TarkovTracker/issues/1771)) ([f25b778](https://github.com/tarkovtracker-org/TarkovTracker/commit/f25b778c07724302ea7998e59b86afcf2c642c69))
* **profile:** clarify identity and visibility in the header ([#1885](https://github.com/tarkovtracker-org/TarkovTracker/issues/1885)) ([ae7b99a](https://github.com/tarkovtracker-org/TarkovTracker/commit/ae7b99a4392b5a6dd13c220749a6ea0ea9033063))
* **profile:** clarify mode badges and tighten the overview ([#1864](https://github.com/tarkovtracker-org/TarkovTracker/issues/1864)) ([06a0945](https://github.com/tarkovtracker-org/TarkovTracker/commit/06a094521c72a5193900a45667ffa83e93026428))
* **architecture:** close Fallow boundary gaps ([#1875](https://github.com/tarkovtracker-org/TarkovTracker/issues/1875)) ([3430162](https://github.com/tarkovtracker-org/TarkovTracker/commit/34301624e893148abe173073ec6a6eba7ff564d6))
* **progress:** explain remote reset recovery outcomes ([#1842](https://github.com/tarkovtracker-org/TarkovTracker/issues/1842)) ([3ac9d78](https://github.com/tarkovtracker-org/TarkovTracker/commit/3ac9d789e7aadc992acc2c2c65fe2315dcaab7b9))
* **tasks:** explain started tasks whose requirements look unmet ([#1799](https://github.com/tarkovtracker-org/TarkovTracker/issues/1799)) ([6532862](https://github.com/tarkovtracker-org/TarkovTracker/commit/6532862b1f938b0aaac564bda3d93ddc439ff761))
* **preferences:** ignore preference loads that finish after the account changes ([#1819](https://github.com/tarkovtracker-org/TarkovTracker/issues/1819)) ([4b945c9](https://github.com/tarkovtracker-org/TarkovTracker/commit/4b945c92bc4f50843bd174ab6016d562762db671))
* **settings:** lock tarkov.dev import confirm while a preview refetch verifies ([#1815](https://github.com/tarkovtracker-org/TarkovTracker/issues/1815)) ([e672e45](https://github.com/tarkovtracker-org/TarkovTracker/commit/e672e45bee19e7a1140ac8abc550608931c3a6a9))
* **profile:** make progress and Collector navigation clearer ([#1866](https://github.com/tarkovtracker-org/TarkovTracker/issues/1866)) ([b2d7ce8](https://github.com/tarkovtracker-org/TarkovTracker/commit/b2d7ce81729e2d1f0b4ca0b9f32b0ac1e15d8d1d))
* **settings:** mask API token displays and share copy feedback ([#1790](https://github.com/tarkovtracker-org/TarkovTracker/issues/1790)) ([b691fc1](https://github.com/tarkovtracker-org/TarkovTracker/commit/b691fc1bb69ba2691c06f9baff9ca409989c169b))
* **profile:** pluralize the seven-day task count ([#1854](https://github.com/tarkovtracker-org/TarkovTracker/issues/1854)) ([8b37ab0](https://github.com/tarkovtracker-org/TarkovTracker/commit/8b37ab099b7d004a172a37251833cecc2b6dcbab))
* **profile:** polish overview cards and daily activity chart ([#1868](https://github.com/tarkovtracker-org/TarkovTracker/issues/1868)) ([c05df35](https://github.com/tarkovtracker-org/TarkovTracker/commit/c05df35210ad6ef62494e5f737fca5f18f627049))
* **data:** preserve storyline pickup locations in the catalog ([#1797](https://github.com/tarkovtracker-org/TarkovTracker/issues/1797)) ([171df2e](https://github.com/tarkovtracker-org/TarkovTracker/commit/171df2e850abe2bc5a940353baf81f5d1f0caf8b))
* **maps:** preserve wheel zoom steps after idle ([#1882](https://github.com/tarkovtracker-org/TarkovTracker/issues/1882)) ([05f6eaf](https://github.com/tarkovtracker-org/TarkovTracker/commit/05f6eaf2951020f90bd92a371f3cdd7f1ecda379))
* **profile:** preview Christmas badge during admin supporter testing ([#1841](https://github.com/tarkovtracker-org/TarkovTracker/issues/1841)) ([92e9c85](https://github.com/tarkovtracker-org/TarkovTracker/commit/92e9c858d458a90401810f93604a0b5ea3a77104))
* **streamer:** report the overlay clipboard result once ([#1772](https://github.com/tarkovtracker-org/TarkovTracker/issues/1772)) ([12cf0ec](https://github.com/tarkovtracker-org/TarkovTracker/commit/12cf0ecc24b47988b0db37c342dc837c201b719f))
* **profile:** show the Christmas badge title in a tooltip ([#1847](https://github.com/tarkovtracker-org/TarkovTracker/issues/1847)) ([ff1b378](https://github.com/tarkovtracker-org/TarkovTracker/commit/ff1b378ff67feed9d893b938b5b86dba72704aca))
* **maps:** show the scroll zoom hint only once ([#1880](https://github.com/tarkovtracker-org/TarkovTracker/issues/1880)) ([db36c6a](https://github.com/tarkovtracker-org/TarkovTracker/commit/db36c6ac89f51f7ce9e4efeff2f2081e012ea282))
* **progress:** warn before unloading unsaved changes ([#1838](https://github.com/tarkovtracker-org/TarkovTracker/issues/1838)) ([0578d4e](https://github.com/tarkovtracker-org/TarkovTracker/commit/0578d4e53b3a8295f8c0a0267324cad70704ecfe))


### Features

* **profile:** add a cosmetic Christmas Founder badge ([#1878](https://github.com/tarkovtracker-org/TarkovTracker/issues/1878)) ([9894f0c](https://github.com/tarkovtracker-org/TarkovTracker/commit/9894f0c6509cdd59968a49274dcbc015e8b2839a))
* **resources:** add armor plate tier list ([#1833](https://github.com/tarkovtracker-org/TarkovTracker/issues/1833)) ([401ff1a](https://github.com/tarkovtracker-org/TarkovTracker/commit/401ff1a9d50037411bd966e247e75d60d3431e41))
* **resources:** add Keep or Sell ([#1832](https://github.com/tarkovtracker-org/TarkovTracker/issues/1832)) ([932d3be](https://github.com/tarkovtracker-org/TarkovTracker/commit/932d3bef77ea0dd651c39f0c6eb2ac86298f484d))
* **observability:** add production runtime and operational signals ([#1867](https://github.com/tarkovtracker-org/TarkovTracker/issues/1867)) ([9e29f1b](https://github.com/tarkovtracker-org/TarkovTracker/commit/9e29f1b636bf1e1d7634022bbc1e29ae6cb940c2))
* **resources:** add Tarkov Team Finder ([#1829](https://github.com/tarkovtracker-org/TarkovTracker/issues/1829)) ([646502f](https://github.com/tarkovtracker-org/TarkovTracker/commit/646502f25cea9913ccb5cbbfbc1f8daef73607bf))
* add the Season 2 Supporter Pass ([#1699](https://github.com/tarkovtracker-org/TarkovTracker/issues/1699)) ([a7b655f](https://github.com/tarkovtracker-org/TarkovTracker/commit/a7b655fc0f6dff9582e3fbf25f84b1b9e783ea8f))
* **traders:** allow trader reputation above 10 ([#1801](https://github.com/tarkovtracker-org/TarkovTracker/issues/1801)) ([db47ed2](https://github.com/tarkovtracker-org/TarkovTracker/commit/db47ed2a3c2161b967702ee5f0edb7460ede01d9))
* **billing:** cap new Season 2 passes at 365 days ([#1840](https://github.com/tarkovtracker-org/TarkovTracker/issues/1840)) ([a37846b](https://github.com/tarkovtracker-org/TarkovTracker/commit/a37846ba17513793577df369111ddbcc42f34f6d))
* **maps:** customize wheel and double-click controls ([#1879](https://github.com/tarkovtracker-org/TarkovTracker/issues/1879)) ([ed74aa2](https://github.com/tarkovtracker-org/TarkovTracker/commit/ed74aa2539156ac5548ffac6b6c2b061de802fa2))
* **maps:** customize your position marker appearance ([#1883](https://github.com/tarkovtracker-org/TarkovTracker/issues/1883)) ([3090fe4](https://github.com/tarkovtracker-org/TarkovTracker/commit/3090fe4e26744fc776a732f08d53c91ccd67b339))
* **profile:** group activity and chart daily progress ([#1850](https://github.com/tarkovtracker-org/TarkovTracker/issues/1850)) ([1b36fcd](https://github.com/tarkovtracker-org/TarkovTracker/commit/1b36fcd797acf239c5d529c3f2d4dabf68180beb))
* **maps:** include completed story pickups in the All tab ([#1800](https://github.com/tarkovtracker-org/TarkovTracker/issues/1800)) ([e60c359](https://github.com/tarkovtracker-org/TarkovTracker/commit/e60c359d1825661a7b1cb4e9872ba1ca0a460579))
* **admin:** launch the local Tarkov weapon builder ([#1835](https://github.com/tarkovtracker-org/TarkovTracker/issues/1835)) ([44b3400](https://github.com/tarkovtracker-org/TarkovTracker/commit/44b34003994db8b8455a7fa4ea44b6855993ffd0))
* **profile:** publish and preview shared profile appearance ([#1884](https://github.com/tarkovtracker-org/TarkovTracker/issues/1884)) ([ef04779](https://github.com/tarkovtracker-org/TarkovTracker/commit/ef04779841a62be7bfc1fea768d85bcf73e5a0b9))
* **leaderboards:** rank by profile freshness ([#1870](https://github.com/tarkovtracker-org/TarkovTracker/issues/1870)) ([e5c1f1e](https://github.com/tarkovtracker-org/TarkovTracker/commit/e5c1f1e6d68fd249b7437e85cb46fd3963fa717d))
* **profile:** redesign operator showcase and add preview test account ([#1830](https://github.com/tarkovtracker-org/TarkovTracker/issues/1830)) ([3e03028](https://github.com/tarkovtracker-org/TarkovTracker/commit/3e030286ff6b592e0d84fd4badf2279f91ba0a76))
* show Kappa progression by trader loyalty group ([#1826](https://github.com/tarkovtracker-org/TarkovTracker/issues/1826)) ([a4e5c93](https://github.com/tarkovtracker-org/TarkovTracker/commit/a4e5c93757d8a780c6f7b9b53ff5e73b7d9e7e2c))
* **auth:** show last used sign-in method ([#1821](https://github.com/tarkovtracker-org/TarkovTracker/issues/1821)) ([a0200b3](https://github.com/tarkovtracker-org/TarkovTracker/commit/a0200b37a4952fd236eab28d3272750ad44daa49))
* **maps:** show storyline objectives by task status ([#1788](https://github.com/tarkovtracker-org/TarkovTracker/issues/1788)) ([a6dead7](https://github.com/tarkovtracker-org/TarkovTracker/commit/a6dead78367b46005657fa156e95becefd4fd2ca))
* **monitoring:** surface billing processing and cloud sync failures ([#1860](https://github.com/tarkovtracker-org/TarkovTracker/issues/1860)) ([e2da576](https://github.com/tarkovtracker-org/TarkovTracker/commit/e2da576ea91ebb1cccb1571e2b7a400d40d53670))
* **profile:** unify supporter badges with icon-only shields and tooltips ([#1849](https://github.com/tarkovtracker-org/TarkovTracker/issues/1849)) ([292dfb7](https://github.com/tarkovtracker-org/TarkovTracker/commit/292dfb789aea21198e6c1930f28c36d01b8d3451))


### Performance Improvements

* **db:** add atomic gateway accounting and preference-aware progress RPCs ([#1874](https://github.com/tarkovtracker-org/TarkovTracker/issues/1874)) ([a5fd956](https://github.com/tarkovtracker-org/TarkovTracker/commit/a5fd956fa23fbba9cedeb9c8cc04aac8b8532df7))
* **tasks:** add authenticated manifest-only availability checks ([#1881](https://github.com/tarkovtracker-org/TarkovTracker/issues/1881)) ([98ba0ef](https://github.com/tarkovtracker-org/TarkovTracker/commit/98ba0ef833f4ae036e5c0edfe830f7e43726fe8d))
* **navigation:** defer settings and import chunks until interaction ([#1814](https://github.com/tarkovtracker-org/TarkovTracker/issues/1814)) ([4188986](https://github.com/tarkovtracker-org/TarkovTracker/commit/4188986628187ced27546094dc072b66b4b0a2ba))
* **tasks:** index quest counts for the map picker ([#1798](https://github.com/tarkovtracker-org/TarkovTracker/issues/1798)) ([b27a0e0](https://github.com/tarkovtracker-org/TarkovTracker/commit/b27a0e019483b83b734a1938766598aa8841e7c1))
* **seo:** keep the full locale out of the entry bundle ([#1839](https://github.com/tarkovtracker-org/TarkovTracker/issues/1839)) ([c2226bc](https://github.com/tarkovtracker-org/TarkovTracker/commit/c2226bc930c6544656467556d9658378b4836cf9))
* **streamer:** prepare neutral Kappa catalogs and reuse viewer profile path ([#1872](https://github.com/tarkovtracker-org/TarkovTracker/issues/1872)) ([38b194d](https://github.com/tarkovtracker-org/TarkovTracker/commit/38b194d9a9b193cd88cf8e19ce256ef65545e457))
* **tasks:** reuse bounded per-mode availability indexes ([#1871](https://github.com/tarkovtracker-org/TarkovTracker/issues/1871)) ([53e0ffa](https://github.com/tarkovtracker-org/TarkovTracker/commit/53e0ffa44cde46b093eaeb69ca6a997867fbfab3))
* **supabase:** reuse normalized API history during progress sync ([#1773](https://github.com/tarkovtracker-org/TarkovTracker/issues/1773)) ([a142047](https://github.com/tarkovtracker-org/TarkovTracker/commit/a14204700d199da59f4682651ac3c56e89f8153f))
* reuse release-validated quest catalogs for map availability ([#1857](https://github.com/tarkovtracker-org/TarkovTracker/issues/1857)) ([22c0fd3](https://github.com/tarkovtracker-org/TarkovTracker/commit/22c0fd3f62a44ae62ad69fdd5d749a4569d4df32))
* **catalog:** reuse verified gzip responses for seven more datasets ([#1869](https://github.com/tarkovtracker-org/TarkovTracker/issues/1869)) ([226da6e](https://github.com/tarkovtracker-org/TarkovTracker/commit/226da6ecaf02cc37c10eb5d5b3377517723f8924))
* share pending EFT account-name lookups across views ([#1862](https://github.com/tarkovtracker-org/TarkovTracker/issues/1862)) ([a80937c](https://github.com/tarkovtracker-org/TarkovTracker/commit/a80937ca48368f5bc88f30dea4d5bfee56e8812f))
* **progress:** unblock cold guest startup ([#1843](https://github.com/tarkovtracker-org/TarkovTracker/issues/1843)) ([856502d](https://github.com/tarkovtracker-org/TarkovTracker/commit/856502de9eff17477f2989e8801eb2892d6e9430))

# [1.93.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.92.0...v1.93.0) (2026-12-13)


### Bug Fixes

* **prestige:** ask when the player prestiged in game and stop silent import failures ([#1687](https://github.com/tarkovtracker-org/TarkovTracker/issues/1687)) ([14ed7cc](https://github.com/tarkovtracker-org/TarkovTracker/commit/14ed7cc19e745409cef5adb9f8ca1aff5a69c4c1))
* **live-sync:** clarify Firefox and Brave options ([#1729](https://github.com/tarkovtracker-org/TarkovTracker/issues/1729)) ([4c33fe8](https://github.com/tarkovtracker-org/TarkovTracker/commit/4c33fe8303a053b94f0b32fcaf086a8db26f4f48))
* **activity:** expand API sync changes ([#1685](https://github.com/tarkovtracker-org/TarkovTracker/issues/1685)) ([2479f92](https://github.com/tarkovtracker-org/TarkovTracker/commit/2479f92b2af6d8218f9fa6414f4f839b17012521))
* **maps:** expose Live Sync setup and remember Follow ([#1718](https://github.com/tarkovtracker-org/TarkovTracker/issues/1718)) ([fa081c3](https://github.com/tarkovtracker-org/TarkovTracker/commit/fa081c3e925838eba7095d073ec8d64d26eaf6a2))
* **maps:** hide drawing while satellite artwork is active ([#1693](https://github.com/tarkovtracker-org/TarkovTracker/issues/1693)) ([3e110a0](https://github.com/tarkovtracker-org/TarkovTracker/commit/3e110a0d7bbbeaf8271bf340eab7550256c774c7))
* isolate reward fields in quest availability ([#1695](https://github.com/tarkovtracker-org/TarkovTracker/issues/1695)) ([2347038](https://github.com/tarkovtracker-org/TarkovTracker/commit/2347038b6f2ee5a4206b3d65335d8a82be30832e))
* **tasks:** keep Maps visible when saved preferences load after navigation ([#1767](https://github.com/tarkovtracker-org/TarkovTracker/issues/1767)) ([e5fdf65](https://github.com/tarkovtracker-org/TarkovTracker/commit/e5fdf6584d7e9051582794160165ed790626fe4c))
* **maps:** keep the raid clock clear of the map title on mobile ([#1745](https://github.com/tarkovtracker-org/TarkovTracker/issues/1745)) ([e1a0c90](https://github.com/tarkovtracker-org/TarkovTracker/commit/e1a0c90231694a0bc3c2b640e66f10d2f3aaaf75))
* **leaderboards:** load Twitch links only from R2 ([#1689](https://github.com/tarkovtracker-org/TarkovTracker/issues/1689)) ([0155c4a](https://github.com/tarkovtracker-org/TarkovTracker/commit/0155c4a5cd1c759a08fca4b00e3c0f12fe2fa0e4))
* **maps:** open the confirmed raid map on screenshot ([#1723](https://github.com/tarkovtracker-org/TarkovTracker/issues/1723)) ([c3d377c](https://github.com/tarkovtracker-org/TarkovTracker/commit/c3d377c23a55217140dae6f4784e6a8631d29172))
* pause seasonal progress between seasons ([#1715](https://github.com/tarkovtracker-org/TarkovTracker/issues/1715)) ([53d5940](https://github.com/tarkovtracker-org/TarkovTracker/commit/53d59403f26ed4fcf49d9ccdb1bc785ec0feff0a))
* **tasks:** preserve scroll position when a task completes ([#1726](https://github.com/tarkovtracker-org/TarkovTracker/issues/1726)) ([e9f0f92](https://github.com/tarkovtracker-org/TarkovTracker/commit/e9f0f92b4e8ca38048e1c0aceb658a62751a492d))
* **shell:** prevent the mobile drawer from squeezing page content ([#1768](https://github.com/tarkovtracker-org/TarkovTracker/issues/1768)) ([5b3f9b9](https://github.com/tarkovtracker-org/TarkovTracker/commit/5b3f9b97cb2da2206efdaa37ce1202679b76a463))
* resolve quest items in hideout recipes ([#1704](https://github.com/tarkovtracker-org/TarkovTracker/issues/1704)) ([11df6b5](https://github.com/tarkovtracker-org/TarkovTracker/commit/11df6b5ae9cc5979448a515ee384f631348f1c10))
* **tasks:** restore Available as the working quest view ([#1691](https://github.com/tarkovtracker-org/TarkovTracker/issues/1691)) ([cc68c58](https://github.com/tarkovtracker-org/TarkovTracker/commit/cc68c58c28a46cb6b3a568322f9278f3c17b5cc1))
* **tasks:** restore direct completion on available cards ([#1690](https://github.com/tarkovtracker-org/TarkovTracker/issues/1690)) ([f91b589](https://github.com/tarkovtracker-org/TarkovTracker/commit/f91b589b7558ce20f91c27fd24dca7c3b6de0059))
* **ui:** separate public PvP references from personal trackers ([#1730](https://github.com/tarkovtracker-org/TarkovTracker/issues/1730)) ([cacbbf2](https://github.com/tarkovtracker-org/TarkovTracker/commit/cacbbf22b3364065fdb59dd4eeeb5d4c9ef2c1cf))
* serve a multi-resolution favicon with the current logo ([#1757](https://github.com/tarkovtracker-org/TarkovTracker/issues/1757)) ([d483755](https://github.com/tarkovtracker-org/TarkovTracker/commit/d4837550de9d129f4797cf01bf0e96151a180a9b))
* **maps:** show raid server details on demand ([#1725](https://github.com/tarkovtracker-org/TarkovTracker/issues/1725)) ([55dad11](https://github.com/tarkovtracker-org/TarkovTracker/commit/55dad119a5f7d8eda3bf86db78e0e637e689de7e))
* **billing:** show the refund terms in Stripe Checkout ([#1702](https://github.com/tarkovtracker-org/TarkovTracker/issues/1702)) ([2688127](https://github.com/tarkovtracker-org/TarkovTracker/commit/26881272758f1015228ec0fd3e92ca75bcc5b155))
* **shell:** simplify the EFT sync menu and stop the Live badge flashing ([#1743](https://github.com/tarkovtracker-org/TarkovTracker/issues/1743)) ([55176c9](https://github.com/tarkovtracker-org/TarkovTracker/commit/55176c9c3d337c9ecdab24e371ff3ff414d9d44b))


### Features

* **maps:** add a Maps sidebar entry and link quest map badges to the map ([#1713](https://github.com/tarkovtracker-org/TarkovTracker/issues/1713)) ([baae568](https://github.com/tarkovtracker-org/TarkovTracker/commit/baae5682e3233143669e70ac472d2f6a42896874))
* **resources:** add an interactive ammo scatter plot and sortable stats table ([#1738](https://github.com/tarkovtracker-org/TarkovTracker/issues/1738)) ([904dc67](https://github.com/tarkovtracker-org/TarkovTracker/commit/904dc67af0077f3661f182c3eefd13ac0b934f25))
* **pwa:** add installable manifest, offline shell, and safe update prompt ([#1737](https://github.com/tarkovtracker-org/TarkovTracker/issues/1737)) ([f0b197c](https://github.com/tarkovtracker-org/TarkovTracker/commit/f0b197c12e94baa22d04206d47c5b3fce39551d0))
* **maps:** add opt-in screenshot cleanup ([#1720](https://github.com/tarkovtracker-org/TarkovTracker/issues/1720)) ([57da060](https://github.com/tarkovtracker-org/TarkovTracker/commit/57da060a732b150741ea1ae5c9d9613203cc8c66))
* **maps:** add private raid server details ([#1722](https://github.com/tarkovtracker-org/TarkovTracker/issues/1722)) ([08a2951](https://github.com/tarkovtracker-org/TarkovTracker/commit/08a2951974809cab48f0a7e9a4c4b074e4219b57))
* **theme:** add winter lights, snowfall and a one-click toggle ([#1740](https://github.com/tarkovtracker-org/TarkovTracker/issues/1740)) ([8c6c772](https://github.com/tarkovtracker-org/TarkovTracker/commit/8c6c772cac79d57c01da4b7ec8c29fb9860f8962))
* **maps:** add Woods satellite view and artwork credits ([#1688](https://github.com/tarkovtracker-org/TarkovTracker/issues/1688)) ([7793fb9](https://github.com/tarkovtracker-org/TarkovTracker/commit/7793fb9e650c54c638bfcea7bda377024c2a9674))
* **tasks:** collapse or expand all quest cards on Maps ([#1742](https://github.com/tarkovtracker-org/TarkovTracker/issues/1742)) ([e29bf43](https://github.com/tarkovtracker-org/TarkovTracker/commit/e29bf43672e058003a8a8c58c5481bda9fa3d3be))
* **tasks:** combine filters and display preferences in one toolbar menu ([#1763](https://github.com/tarkovtracker-org/TarkovTracker/issues/1763)) ([0813a53](https://github.com/tarkovtracker-org/TarkovTracker/commit/0813a53aebd3550294d3562b1e954ad0483817cc))
* compute authoritative map quest availability ([#1694](https://github.com/tarkovtracker-org/TarkovTracker/issues/1694)) ([3db61e2](https://github.com/tarkovtracker-org/TarkovTracker/commit/3db61e2943784df874b5f90b68f5df2dcac5a0c3))
* **maps:** extend satellite imagery to supported locations ([#1692](https://github.com/tarkovtracker-org/TarkovTracker/issues/1692)) ([6a2a359](https://github.com/tarkovtracker-org/TarkovTracker/commit/6a2a359c3e6436edf10fd3d137ebee462003d43d))
* **traders:** give loyalty, quests and unlocks a dedicated page ([#1747](https://github.com/tarkovtracker-org/TarkovTracker/issues/1747)) ([2109977](https://github.com/tarkovtracker-org/TarkovTracker/commit/2109977f52f44b16ce9d58d1b1df5ab577f86208))
* **maps:** keep raid position connected and follow the active raid ([#1701](https://github.com/tarkovtracker-org/TarkovTracker/issues/1701)) ([9f583a7](https://github.com/tarkovtracker-org/TarkovTracker/commit/9f583a7d6b992ef91bb412a96d4347dce2a17f29))
* **maps:** reorganize map controls into one Map options panel ([#1765](https://github.com/tarkovtracker-org/TarkovTracker/issues/1765)) ([1efcc68](https://github.com/tarkovtracker-org/TarkovTracker/commit/1efcc68e5267ac7bd67af186babc928a522d7424))
* **traders:** restore Tasks by trader and make standing editable inline ([#1769](https://github.com/tarkovtracker-org/TarkovTracker/issues/1769)) ([71846b7](https://github.com/tarkovtracker-org/TarkovTracker/commit/71846b77a200af874c9406582adb13633131478a))
* **omnibar:** show keep or sell advice for catalog items ([#1728](https://github.com/tarkovtracker-org/TarkovTracker/issues/1728)) ([0a6ec99](https://github.com/tarkovtracker-org/TarkovTracker/commit/0a6ec99c6ed37a2425ddb745c1ccdbc5bf88eed3))
* **settings:** simplify navigation, progression and guest controls ([#1739](https://github.com/tarkovtracker-org/TarkovTracker/issues/1739)) ([78530b1](https://github.com/tarkovtracker-org/TarkovTracker/commit/78530b124f84b75407e6d29f9a5de4dc19eb6126))
* **profile:** track achievements and import earned progress from Tarkov.dev ([#1756](https://github.com/tarkovtracker-org/TarkovTracker/issues/1756)) ([9f9a446](https://github.com/tarkovtracker-org/TarkovTracker/commit/9f9a4465286a4928c5feff6bd713a3567677c5d0))
* **prestige:** track each run's start time and keep old logs out of new runs ([#1683](https://github.com/tarkovtracker-org/TarkovTracker/issues/1683)) ([5c65684](https://github.com/tarkovtracker-org/TarkovTracker/commit/5c656843b2c857866106103de804acb05e004e97))
* **tasks:** track explicit acceptance for ordinary tasks ([#715](https://github.com/tarkovtracker-org/TarkovTracker/issues/715)) ([df9e305](https://github.com/tarkovtracker-org/TarkovTracker/commit/df9e305c8fc8a0521e68c2fbd7324bc5fe80f921))
* **maps:** unify screenshot position watcher with app bar live sync ([#1717](https://github.com/tarkovtracker-org/TarkovTracker/issues/1717)) ([395139b](https://github.com/tarkovtracker-org/TarkovTracker/commit/395139bb07c7545578591822ab5b06245197ea45))

# [1.92.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.91.0...v1.92.0) (2026-12-05)


### Bug Fixes

* **profile:** 404 malformed shared-profile paths and tidy profile metadata ([#1677](https://github.com/tarkovtracker-org/TarkovTracker/issues/1677)) ([dae8ae8](https://github.com/tarkovtracker-org/TarkovTracker/commit/dae8ae88830853d98f3ca60a695ce9d008e0ad37))
* bootstrap TarkovTracker in Codex Cloud ([#1639](https://github.com/tarkovtracker-org/TarkovTracker/issues/1639)) ([bc001bd](https://github.com/tarkovtracker-org/TarkovTracker/commit/bc001bde52cd737b30c651c674a0f77ee70c524d))
* configure leaderboard data for production Pages ([#1636](https://github.com/tarkovtracker-org/TarkovTracker/issues/1636)) ([c801acb](https://github.com/tarkovtracker-org/TarkovTracker/commit/c801acb014ae5b46b6138d1a04a93d3fb8b33a43))
* **profile:** correct shared profile privacy and progression ([#1669](https://github.com/tarkovtracker-org/TarkovTracker/issues/1669)) ([13ac82a](https://github.com/tarkovtracker-org/TarkovTracker/commit/13ac82af82f8780db79000b8f81fb729ae0cd88c))
* **supporter:** default to monthly billing ([#1656](https://github.com/tarkovtracker-org/TarkovTracker/issues/1656)) ([6495a30](https://github.com/tarkovtracker-org/TarkovTracker/commit/6495a304b148198fc143707f3cd72d7a71db1cb7))
* **maps:** fill missing Icebreaker boss spawn pins ([#1598](https://github.com/tarkovtracker-org/TarkovTracker/issues/1598)) ([8814c41](https://github.com/tarkovtracker-org/TarkovTracker/commit/8814c41080e19f5b5e23781b2febe0ef48be54d7))
* **profile:** honor sharing visibility and available modes ([#1671](https://github.com/tarkovtracker-org/TarkovTracker/issues/1671)) ([eedb4e6](https://github.com/tarkovtracker-org/TarkovTracker/commit/eedb4e6d979e5a9c67cad5f66bf7264ee1034d77))
* **hideout:** include upstream recipes in the catalog ([#1674](https://github.com/tarkovtracker-org/TarkovTracker/issues/1674)) ([adb0e56](https://github.com/tarkovtracker-org/TarkovTracker/commit/adb0e56f98e2c2e89933eba2d28deeb7e2873f0b))
* **import:** keep large EFT log folders within the evidence budget ([#1587](https://github.com/tarkovtracker-org/TarkovTracker/issues/1587)) ([fab27ce](https://github.com/tarkovtracker-org/TarkovTracker/commit/fab27ce7d7253f1706f5ad42c18fb0cec8a78974))
* **maps:** keep objective hover from panning the map ([#1643](https://github.com/tarkovtracker-org/TarkovTracker/issues/1643)) ([6652948](https://github.com/tarkovtracker-org/TarkovTracker/commit/66529487381d22ecca2bc16d706c6f210ddcb764))
* **dev:** make the game data overlay optional ([#1675](https://github.com/tarkovtracker-org/TarkovTracker/issues/1675)) ([97c2b5b](https://github.com/tarkovtracker-org/TarkovTracker/commit/97c2b5bcc1ef5d916fa54b4bf7d69ff1e191eb5f))
* **progress:** persist verified PvE quest ID aliases ([#1672](https://github.com/tarkovtracker-org/TarkovTracker/issues/1672)) ([e718aff](https://github.com/tarkovtracker-org/TarkovTracker/commit/e718afffc93505231adbfa24f611c97fde707f6d))
* **progress:** preserve guest quest progress across ID changes ([#1648](https://github.com/tarkovtracker-org/TarkovTracker/issues/1648)) ([3109b39](https://github.com/tarkovtracker-org/TarkovTracker/commit/3109b399088f9e5f63a88b14408f128dfb4fca6d))
* **tasks:** preserve quest locale across game mode changes ([#1613](https://github.com/tarkovtracker-org/TarkovTracker/issues/1613)) ([37f09e4](https://github.com/tarkovtracker-org/TarkovTracker/commit/37f09e47cd9b4f3be9ed6bd3d96de1a194eb95b0))
* **tasks:** preserve quest preferences across ID changes ([#1647](https://github.com/tarkovtracker-org/TarkovTracker/issues/1647)) ([ca3cbc5](https://github.com/tarkovtracker-org/TarkovTracker/commit/ca3cbc5c31770cd8d4b871a8ae40e5459c48515a))
* **progress:** preserve quest progress across backup restores ([#1650](https://github.com/tarkovtracker-org/TarkovTracker/issues/1650)) ([b09d941](https://github.com/tarkovtracker-org/TarkovTracker/commit/b09d94109d5a25f552edaf4243157eeeb8f7a5c1))
* **progress:** project quest aliases in prestige and team summaries ([#1652](https://github.com/tarkovtracker-org/TarkovTracker/issues/1652)) ([89164e8](https://github.com/tarkovtracker-org/TarkovTracker/commit/89164e8d6d3a8f02cb9d92ac9e64fde6347d9656))
* **progress:** reconcile quest IDs in shared progress views ([#1651](https://github.com/tarkovtracker-org/TarkovTracker/issues/1651)) ([0b2a1c5](https://github.com/tarkovtracker-org/TarkovTracker/commit/0b2a1c53c203afa281c7827eaa443e238e90fe99))
* **analytics:** redact search queries and measure OAuth callbacks ([#1621](https://github.com/tarkovtracker-org/TarkovTracker/issues/1621)) ([718a81e](https://github.com/tarkovtracker-org/TarkovTracker/commit/718a81ef925a36058bfafb36e2e6f5e7f2312557))
* **tasks:** require evidence of Shifting Balance acceptance ([#1590](https://github.com/tarkovtracker-org/TarkovTracker/issues/1590)) ([9909b7b](https://github.com/tarkovtracker-org/TarkovTracker/commit/9909b7bb8bb4626160879fc8696878c8124e1d6f))
* **maps:** restore Icebreaker and variant boss coverage ([#1594](https://github.com/tarkovtracker-org/TarkovTracker/issues/1594)) ([51a8054](https://github.com/tarkovtracker-org/TarkovTracker/commit/51a8054aede2baee818a2d288af5a0f894a47152))
* **maps:** restore verified boss pins across three maps ([#1599](https://github.com/tarkovtracker-org/TarkovTracker/issues/1599)) ([8826f02](https://github.com/tarkovtracker-org/TarkovTracker/commit/8826f026bbbd528234b5f7165b66626e1f2e8a4f))
* **db:** run inactive cleanup nightly with a seven-day grace period ([#1670](https://github.com/tarkovtracker-org/TarkovTracker/issues/1670)) ([4d38a00](https://github.com/tarkovtracker-org/TarkovTracker/commit/4d38a00719298ddf76f4ffa90d0f62a1d56aac5f))
* **supporter:** update prepaid discounts for new signups ([#1668](https://github.com/tarkovtracker-org/TarkovTracker/issues/1668)) ([5b6c961](https://github.com/tarkovtracker-org/TarkovTracker/commit/5b6c961ed950544e85b8ae94d550afeae632fd4d))
* **seasonal:** use Battlestate’s Season 1 shutdown time ([#1682](https://github.com/tarkovtracker-org/TarkovTracker/issues/1682)) ([611b80f](https://github.com/tarkovtracker-org/TarkovTracker/commit/611b80f1b3e547556b797a4c42544b119e57f01b))
* **catalog:** verify populated quest aliases before publication ([#1653](https://github.com/tarkovtracker-org/TarkovTracker/issues/1653)) ([d345fae](https://github.com/tarkovtracker-org/TarkovTracker/commit/d345faebb717bbcc034a50aaa355494ae7a7501c))
* **tasks:** verify task aliases after cached startup ([#1655](https://github.com/tarkovtracker-org/TarkovTracker/issues/1655)) ([2acb991](https://github.com/tarkovtracker-org/TarkovTracker/commit/2acb991d89073807516c7c20b2a02d437029778e))


### Features

* **imports:** add in-browser EFT Logs Live Auto-Sync ([#1679](https://github.com/tarkovtracker-org/TarkovTracker/issues/1679)) ([8d6890a](https://github.com/tarkovtracker-org/TarkovTracker/commit/8d6890aea6e414718fc2e2cd6c2e501d42bdfb1c))
* **leaderboards:** add player search ([#1649](https://github.com/tarkovtracker-org/TarkovTracker/issues/1649)) ([4584e11](https://github.com/tarkovtracker-org/TarkovTracker/commit/4584e11ff1110837cf77a463f25a4d75e3785872))
* **leaderboards:** add sort order and PMC K/D ([#1644](https://github.com/tarkovtracker-org/TarkovTracker/issues/1644)) ([a507612](https://github.com/tarkovtracker-org/TarkovTracker/commit/a5076128047f9e833178b5e95b119841ebfc0042))
* **leaderboards:** add Twitch links to player rows ([#1637](https://github.com/tarkovtracker-org/TarkovTracker/issues/1637)) ([2174bca](https://github.com/tarkovtracker-org/TarkovTracker/commit/2174bca716d67d206d8d5cc872fe376d8578b4c7))
* **db:** capture hourly progress sync timing ([#1593](https://github.com/tarkovtracker-org/TarkovTracker/issues/1593)) ([3b46df4](https://github.com/tarkovtracker-org/TarkovTracker/commit/3b46df464bd076767efb059c4ebdf275bde30450))
* **leaderboards:** configure Twitch channels in R2 ([#1642](https://github.com/tarkovtracker-org/TarkovTracker/issues/1642)) ([c5f881b](https://github.com/tarkovtracker-org/TarkovTracker/commit/c5f881b5cd8148e0dd6cfa68145c60a9f81e055a))
* derive trader standing from quest rewards ([#1600](https://github.com/tarkovtracker-org/TarkovTracker/issues/1600)) ([580a510](https://github.com/tarkovtracker-org/TarkovTracker/commit/580a510ea176b34e1b38da19d2286ccd98be7a93))
* expire admin audit logs after 90 days ([#1605](https://github.com/tarkovtracker-org/TarkovTracker/issues/1605)) ([b01a957](https://github.com/tarkovtracker-org/TarkovTracker/commit/b01a9576109dec8199d4da8b049ce721c85048cd))
* **maps:** group Icebreaker floor picker ([#1596](https://github.com/tarkovtracker-org/TarkovTracker/issues/1596)) ([5f7643b](https://github.com/tarkovtracker-org/TarkovTracker/commit/5f7643bd2f1a3417427af55b63377436689971d3))
* **setup:** guide players through progress recovery ([#1580](https://github.com/tarkovtracker-org/TarkovTracker/issues/1580)) ([b3836b1](https://github.com/tarkovtracker-org/TarkovTracker/commit/b3836b1e575a287d70398b6e668516465a8e7fbc))
* **tasks:** include the alias ledger in task-core catalogs ([#1628](https://github.com/tarkovtracker-org/TarkovTracker/issues/1628)) ([1e12566](https://github.com/tarkovtracker-org/TarkovTracker/commit/1e12566443ab98eade76e4dbe7c3971d5620a304))
* move the admin panel into main navigation ([#1603](https://github.com/tarkovtracker-org/TarkovTracker/issues/1603)) ([1fb0cde](https://github.com/tarkovtracker-org/TarkovTracker/commit/1fb0cdeff7c8a76ff2c44843a0e6bc7213bd795c))
* **progress:** prepare Honest Review alias activation ([#1654](https://github.com/tarkovtracker-org/TarkovTracker/issues/1654)) ([d09bcb1](https://github.com/tarkovtracker-org/TarkovTracker/commit/d09bcb18bc72fb3a256a83fbaf8b3bc154b73f73))
* **progress:** preserve quest progress across task ID changes ([#1645](https://github.com/tarkovtracker-org/TarkovTracker/issues/1645)) ([e72d71c](https://github.com/tarkovtracker-org/TarkovTracker/commit/e72d71c3e1eb2b15b8e5aff720df665bdadb4f25))
* **leaderboards:** rebuild the player leaderboard page ([#1681](https://github.com/tarkovtracker-org/TarkovTracker/issues/1681)) ([94146a7](https://github.com/tarkovtracker-org/TarkovTracker/commit/94146a7de2dc3e4a941f3cb10060d8648fe401c8))
* **settings:** redesign skills management for faster scanning ([#1579](https://github.com/tarkovtracker-org/TarkovTracker/issues/1579)) ([9724726](https://github.com/tarkovtracker-org/TarkovTracker/commit/9724726cdb1be709a609696041b877500aac2f4e))
* **imports:** remember EFT logs folder, resolve account names, and show delta preview ([#1678](https://github.com/tarkovtracker-org/TarkovTracker/issues/1678)) ([f4fdae9](https://github.com/tarkovtracker-org/TarkovTracker/commit/f4fdae9a1b2e12ac75525dac90398dccd3e3c051))
* scan the Tarkov stash window from Needed Items ([#1602](https://github.com/tarkovtracker-org/TarkovTracker/issues/1602)) ([1748ba7](https://github.com/tarkovtracker-org/TarkovTracker/commit/1748ba79a2b4cb71a658346faedace1bba8fa459))
* **maps:** show boss spawns and raid chances ([#1592](https://github.com/tarkovtracker-org/TarkovTracker/issues/1592)) ([4440fe8](https://github.com/tarkovtracker-org/TarkovTracker/commit/4440fe82dd660a0d2f6a8f391a054b08e6c9bece))
* **seasonal:** show localized Season 2 preview text ([#1607](https://github.com/tarkovtracker-org/TarkovTracker/issues/1607)) ([84f5f83](https://github.com/tarkovtracker-org/TarkovTracker/commit/84f5f8326775afdef9ab7fc4fcb04ae6aebf8038))
* **maps:** show screenshot-based raid position ([#1661](https://github.com/tarkovtracker-org/TarkovTracker/issues/1661)) ([67e3e22](https://github.com/tarkovtracker-org/TarkovTracker/commit/67e3e2230fcace43c5adbeedb44338abe6dee64d))
* start player leaderboard sync and rankings ([#1629](https://github.com/tarkovtracker-org/TarkovTracker/issues/1629)) ([0a1bb6b](https://github.com/tarkovtracker-org/TarkovTracker/commit/0a1bb6b59c7e724fb0c5bc8641b6e8bc72af2fba))
* **resources:** streamline resources hub, guide navigation, and copy ([#1578](https://github.com/tarkovtracker-org/TarkovTracker/issues/1578)) ([854d755](https://github.com/tarkovtracker-org/TarkovTracker/commit/854d75581f00c804e7032c782ab77992826439c1))
* **shell:** surface Supporter and simplify the app bar ([#1606](https://github.com/tarkovtracker-org/TarkovTracker/issues/1606)) ([c5d1a9f](https://github.com/tarkovtracker-org/TarkovTracker/commit/c5d1a9fb4ab46d5239b9d0d989611d4627b034f7))
* **analytics:** track guided setup and progress imports ([#1624](https://github.com/tarkovtracker-org/TarkovTracker/issues/1624)) ([729182c](https://github.com/tarkovtracker-org/TarkovTracker/commit/729182cd97ae618230523f857fb0bf2e4174ce67))
* track the supporter conversion funnel ([#1618](https://github.com/tarkovtracker-org/TarkovTracker/issues/1618)) ([1f39168](https://github.com/tarkovtracker-org/TarkovTracker/commit/1f39168824f9db6bc5c8416baedf98c6e05d8bb3))


### Performance Improvements

* **db:** add revisions for conditional API progress reads ([#1619](https://github.com/tarkovtracker-org/TarkovTracker/issues/1619)) ([a0488fe](https://github.com/tarkovtracker-org/TarkovTracker/commit/a0488fed0c5db0fc618301cfda5abe055e54cb23))
* **db:** avoid repeated progress API history sanitization ([#1616](https://github.com/tarkovtracker-org/TarkovTracker/issues/1616)) ([cd7f745](https://github.com/tarkovtracker-org/TarkovTracker/commit/cd7f7454a3b8e07af8a652bfff905d481b0a89c8))
* batch leaderboard snapshot uploads ([#1633](https://github.com/tarkovtracker-org/TarkovTracker/issues/1633)) ([bb170e0](https://github.com/tarkovtracker-org/TarkovTracker/commit/bb170e0818178f38fcd3cbbd8278ab1ff328b82c))
* **db:** batch progress confirmation validation ([#1591](https://github.com/tarkovtracker-org/TarkovTracker/issues/1591)) ([0ad46d2](https://github.com/tarkovtracker-org/TarkovTracker/commit/0ad46d26542baa11c0e4351b76d159e39a06cf3d))
* **needed-items:** overlap catalog localization startup ([#1623](https://github.com/tarkovtracker-org/TarkovTracker/issues/1623)) ([a3840bb](https://github.com/tarkovtracker-org/TarkovTracker/commit/a3840bb9ca8d05f3d386c3676181c531401fd614))
* **needed-items:** prioritize startup quest requirements ([#1622](https://github.com/tarkovtracker-org/TarkovTracker/issues/1622)) ([3457d8c](https://github.com/tarkovtracker-org/TarkovTracker/commit/3457d8c659454b56f0f407612945d2242ebec48f))
* run leaderboard backfill in guarded 15-minute cycles ([#1634](https://github.com/tarkovtracker-org/TarkovTracker/issues/1634)) ([468e1f0](https://github.com/tarkovtracker-org/TarkovTracker/commit/468e1f0f367f352dad495611aa73df86f032ba3e))
* **profile:** share cached shared-profile payloads across viewers ([#1676](https://github.com/tarkovtracker-org/TarkovTracker/issues/1676)) ([e36841e](https://github.com/tarkovtracker-org/TarkovTracker/commit/e36841e1984893f419b6cc707e07f0a2a7ad9eed))
* **tasks:** speed up cold and warm quest startup ([#1620](https://github.com/tarkovtracker-org/TarkovTracker/issues/1620)) ([f5819d5](https://github.com/tarkovtracker-org/TarkovTracker/commit/f5819d5cc98db2d4711465ae3bb22d1dface3cee))
* **precompute:** stage catalog uploads concurrently ([#1625](https://github.com/tarkovtracker-org/TarkovTracker/issues/1625)) ([0fafa45](https://github.com/tarkovtracker-org/TarkovTracker/commit/0fafa4561a2bfcdc2c8caa930b01a20aae8b7173))

# [1.91.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.90.0...v1.91.0) (2026-11-25)


### Bug Fixes

* brand the iPhone Home Screen web app ([#1505](https://github.com/tarkovtracker-org/TarkovTracker/issues/1505)) ([2b70266](https://github.com/tarkovtracker-org/TarkovTracker/commit/2b70266034a3a153efb6baf2c9aa1243adf4e67d))
* **maps:** clarify extract sources and remove named attribution ([#1478](https://github.com/tarkovtracker-org/TarkovTracker/issues/1478)) ([ae501a1](https://github.com/tarkovtracker-org/TarkovTracker/commit/ae501a19e59165fbbfb5f7b094e6b47b1ad9c5ce))
* **tasks:** compact weapon alternatives on objectives ([#1514](https://github.com/tarkovtracker-org/TarkovTracker/issues/1514)) ([1783a4c](https://github.com/tarkovtracker-org/TarkovTracker/commit/1783a4ca5c2448b13ad67e292d32d9d926675ffc))
* **auth:** complete Discord identity-link callbacks on Settings ([#1453](https://github.com/tarkovtracker-org/TarkovTracker/issues/1453)) ([93d3efd](https://github.com/tarkovtracker-org/TarkovTracker/commit/93d3efdb6306158c379440fa9f2771a9691f87d8))
* **security:** conceal private profile existence ([#1444](https://github.com/tarkovtracker-org/TarkovTracker/issues/1444)) ([f6d437c](https://github.com/tarkovtracker-org/TarkovTracker/commit/f6d437c02ba5631c1c366cee1a774e0eda615128))
* **settings:** consolidate progression and app preferences ([#1533](https://github.com/tarkovtracker-org/TarkovTracker/issues/1533)) ([285b933](https://github.com/tarkovtracker-org/TarkovTracker/commit/285b93312de2abc3b120b99ef0e13acd0a1dbff7))
* **seasonal:** correct the Kord Breach end time ([#1562](https://github.com/tarkovtracker-org/TarkovTracker/issues/1562)) ([e1d6278](https://github.com/tarkovtracker-org/TarkovTracker/commit/e1d62786f6a6efb34f0b02fbfe021d59b312c278))
* **tasks:** count checked handovers as fulfilled ([#1512](https://github.com/tarkovtracker-org/TarkovTracker/issues/1512)) ([a3265be](https://github.com/tarkovtracker-org/TarkovTracker/commit/a3265be5d42dcb0a7108f865c98b23d91df5c2bc))
* **sync:** distinguish deferred cloud save retries ([#1541](https://github.com/tarkovtracker-org/TarkovTracker/issues/1541)) ([ca81e7f](https://github.com/tarkovtracker-org/TarkovTracker/commit/ca81e7f383c74ddcf4b986f95a6f77a71125dd20))
* **i18n:** enable Turkish and update Crowdin translations ([#1473](https://github.com/tarkovtracker-org/TarkovTracker/issues/1473)) ([c17a9a1](https://github.com/tarkovtracker-org/TarkovTracker/commit/c17a9a1c786306bc6eb858f72f843e38e4894eea))
* **tasks:** explain shared quest mode mismatches ([#1517](https://github.com/tarkovtracker-org/TarkovTracker/issues/1517)) ([55dbfb9](https://github.com/tarkovtracker-org/TarkovTracker/commit/55dbfb9357b0e0b91e9bf0cc7bd225be3e5628ad))
* **dashboard:** flag unconfirmed trader unlocks ([#1528](https://github.com/tarkovtracker-org/TarkovTracker/issues/1528)) ([886d80d](https://github.com/tarkovtracker-org/TarkovTracker/commit/886d80df31765bf04fc850c076509c4714ab5987))
* **ui:** group cloud save status with app bar controls ([#1540](https://github.com/tarkovtracker-org/TarkovTracker/issues/1540)) ([432a1df](https://github.com/tarkovtracker-org/TarkovTracker/commit/432a1dfd0029854f6a5fb8e06e4f0ec3635f5b0e))
* **tasks:** group quest links by outcome ([#1529](https://github.com/tarkovtracker-org/TarkovTracker/issues/1529)) ([422fc9f](https://github.com/tarkovtracker-org/TarkovTracker/commit/422fc9fb1ffa38065023d1ceb646e1f49e65601a))
* **tasks:** group remaining item alternatives ([#1566](https://github.com/tarkovtracker-org/TarkovTracker/issues/1566)) ([14fb790](https://github.com/tarkovtracker-org/TarkovTracker/commit/14fb790a8406798346856a6be434425ddeb16df2))
* **tasks:** group stash and use-item alternatives ([#1561](https://github.com/tarkovtracker-org/TarkovTracker/issues/1561)) ([daed568](https://github.com/tarkovtracker-org/TarkovTracker/commit/daed568f9b3f6aca85e7537b948efe73b2ac09fd))
* invalidate task objectives after a Tarkov data purge ([#1488](https://github.com/tarkovtracker-org/TarkovTracker/issues/1488)) ([317ed77](https://github.com/tarkovtracker-org/TarkovTracker/commit/317ed778a02b53d9944c2fe9f949d7fb97f27ed2))
* **security:** keep debug exports out of session replay ([#1443](https://github.com/tarkovtracker-org/TarkovTracker/issues/1443)) ([50a9172](https://github.com/tarkovtracker-org/TarkovTracker/commit/50a917201c95bbe999184c2f9b3911369da654ed))
* **needed-items:** keep grouping help out of the filter bar ([#1497](https://github.com/tarkovtracker-org/TarkovTracker/issues/1497)) ([304406f](https://github.com/tarkovtracker-org/TarkovTracker/commit/304406f80b11f5d3f0391ac5d85abd48a725359a))
* **needed-items:** keep mobile view controls on one row ([#1501](https://github.com/tarkovtracker-org/TarkovTracker/issues/1501)) ([ffbef37](https://github.com/tarkovtracker-org/TarkovTracker/commit/ffbef37c28fb3f3fdf1f3795de0023276c1c48f5))
* **drawer:** make game mode and faction controls more compact ([#1524](https://github.com/tarkovtracker-org/TarkovTracker/issues/1524)) ([e6bbb2d](https://github.com/tarkovtracker-org/TarkovTracker/commit/e6bbb2dd84c983ba2c4761707a64f3476607c87b))
* **drawer:** make game mode badges easier to select ([#1519](https://github.com/tarkovtracker-org/TarkovTracker/issues/1519)) ([6814976](https://github.com/tarkovtracker-org/TarkovTracker/commit/68149762ff6d43fcfe15bd253ba401507de5bfe9))
* **tasks:** make grouped item choices tappable on mobile ([#1575](https://github.com/tarkovtracker-org/TarkovTracker/issues/1575)) ([12d12f0](https://github.com/tarkovtracker-org/TarkovTracker/commit/12d12f076956b1087f2252608f70d4d5bd2fe00c))
* **security:** preserve billing history across deletion lease waits ([#1447](https://github.com/tarkovtracker-org/TarkovTracker/issues/1447)) ([19e1d78](https://github.com/tarkovtracker-org/TarkovTracker/commit/19e1d78f69cbefb89bfe5b4675137429c86d07b1))
* **catalog:** preserve objective equipment groups ([#1507](https://github.com/tarkovtracker-org/TarkovTracker/issues/1507)) ([8b92e94](https://github.com/tarkovtracker-org/TarkovTracker/commit/8b92e94a05e80c8e7c2efe3c6e8730b43f86d9e5))
* **import:** preserve readiness when Turnstile is disabled ([#1456](https://github.com/tarkovtracker-org/TarkovTracker/issues/1456)) ([a609ee8](https://github.com/tarkovtracker-org/TarkovTracker/commit/a609ee8e06f8ef3ed47aa22cc6ce089a2246e62f))
* **security:** preserve review withdrawal signals ([#1445](https://github.com/tarkovtracker-org/TarkovTracker/issues/1445)) ([8588a8a](https://github.com/tarkovtracker-org/TarkovTracker/commit/8588a8aa2518fc252a8d9d0361ae5d80bd718c50))
* **preferences:** preserve the legacy hide-collected filter ([#1452](https://github.com/tarkovtracker-org/TarkovTracker/issues/1452)) ([b6a7d62](https://github.com/tarkovtracker-org/TarkovTracker/commit/b6a7d629ed9c6c255fcad438a2937f096803aeca))
* **billing:** prevent duplicate supporter checkout attempts ([#1558](https://github.com/tarkovtracker-org/TarkovTracker/issues/1558)) ([0a5f695](https://github.com/tarkovtracker-org/TarkovTracker/commit/0a5f69506ac8a0e3d0fb57a094e6fd0dfeb8d975))
* **tasks:** put quest alternatives in a compact popover ([#1525](https://github.com/tarkovtracker-org/TarkovTracker/issues/1525)) ([92f328d](https://github.com/tarkovtracker-org/TarkovTracker/commit/92f328db833a7c5868e6fbc944e950e5dcfdb35d))
* **api:** reject non-string token values safely ([#1457](https://github.com/tarkovtracker-org/TarkovTracker/issues/1457)) ([3fc48ed](https://github.com/tarkovtracker-org/TarkovTracker/commit/3fc48ed87bf16506208a31bfdd7abfb5b08783c2))
* **security:** replace reusable Codecov uploads with OIDC ([#1427](https://github.com/tarkovtracker-org/TarkovTracker/issues/1427)) ([9d0dbf0](https://github.com/tarkovtracker-org/TarkovTracker/commit/9d0dbf08c5ffc7f69b834c18ae8235669d2dd384))
* report cache purge audit write failures ([#1493](https://github.com/tarkovtracker-org/TarkovTracker/issues/1493)) ([b604807](https://github.com/tarkovtracker-org/TarkovTracker/commit/b6048079bc0f962010a476f32b8f3b1438b2e76c))
* **security:** require recent sign-in for account deletion ([#1446](https://github.com/tarkovtracker-org/TarkovTracker/issues/1446)) ([3315734](https://github.com/tarkovtracker-org/TarkovTracker/commit/33157345b41d2195de6d6eadee4fd1a64167f99c))
* **sidebar:** restore direct Resources link and inline sub-page toggle ([#1576](https://github.com/tarkovtracker-org/TarkovTracker/issues/1576)) ([cc8cc21](https://github.com/tarkovtracker-org/TarkovTracker/commit/cc8cc21c38b2c638bd5bdb4a7b8decb30ad60bc1))
* **realtime:** restore session before background rejoin ([#1483](https://github.com/tarkovtracker-org/TarkovTracker/issues/1483)) ([9c48362](https://github.com/tarkovtracker-org/TarkovTracker/commit/9c483628f804974bd4b13babdffd01e710694686))
* **security:** retain billing identity until account deletion is safe ([#1428](https://github.com/tarkovtracker-org/TarkovTracker/issues/1428)) ([ea24c92](https://github.com/tarkovtracker-org/TarkovTracker/commit/ea24c922f2f43e2e45971c3157ade7ecaf951942))
* **progress:** retain lower prestige corrections across devices ([#1458](https://github.com/tarkovtracker-org/TarkovTracker/issues/1458)) ([e762826](https://github.com/tarkovtracker-org/TarkovTracker/commit/e7628262c1543e8a9a3a105a4efeb3283068d608))
* **preferences:** retain map tooltip density after reload ([#1454](https://github.com/tarkovtracker-org/TarkovTracker/issues/1454)) ([3dc89cb](https://github.com/tarkovtracker-org/TarkovTracker/commit/3dc89cb8bec71848ccee44c9b9f52d52d01a40b3))
* **auth:** retain the callback grace period while PKCE is pending ([#1460](https://github.com/tarkovtracker-org/TarkovTracker/issues/1460)) ([e19eaa2](https://github.com/tarkovtracker-org/TarkovTracker/commit/e19eaa2d2baabc3c7fc3d4704a393c06f4d1fe4b))
* **ui:** retire the Kappa and Lightkeeper tracker ([#1534](https://github.com/tarkovtracker-org/TarkovTracker/issues/1534)) ([d71384c](https://github.com/tarkovtracker-org/TarkovTracker/commit/d71384c276a3873b1164035e66cf76432a1b8b0b))
* **tasks:** retry failed objective loads ([#1496](https://github.com/tarkovtracker-org/TarkovTracker/issues/1496)) ([829ccea](https://github.com/tarkovtracker-org/TarkovTracker/commit/829cceaae7ece5ba968e085a562f0814ce12049f))
* **tasks:** show and link quest alternatives on task cards ([#1523](https://github.com/tarkovtracker-org/TarkovTracker/issues/1523)) ([844c828](https://github.com/tarkovtracker-org/TarkovTracker/commit/844c828f69354403ff6dccb3df3850c2d4e90846))
* **tasks:** show assembled weapon preset images ([#1522](https://github.com/tarkovtracker-org/TarkovTracker/issues/1522)) ([cfcc29c](https://github.com/tarkovtracker-org/TarkovTracker/commit/cfcc29c8f7900042f4a84203aff388ba87daa5d2))
* **settings:** show the unique linked Discord username ([#1449](https://github.com/tarkovtracker-org/TarkovTracker/issues/1449)) ([b9b2582](https://github.com/tarkovtracker-org/TarkovTracker/commit/b9b2582d1414b61fc97571f613b2434b99b96ff8))
* **settings:** simplify API token cards and keep activity steady ([#1544](https://github.com/tarkovtracker-org/TarkovTracker/issues/1544)) ([fda65c4](https://github.com/tarkovtracker-org/TarkovTracker/commit/fda65c4fe303e2c31948f120fb942ad95a5892b8))
* **maps:** simplify shared extract legend ([#1476](https://github.com/tarkovtracker-org/TarkovTracker/issues/1476)) ([9d93750](https://github.com/tarkovtracker-org/TarkovTracker/commit/9d93750c2983254701b68d64e8d27ae581236f4f))
* **data:** skip malformed optional translation paths safely ([#1455](https://github.com/tarkovtracker-org/TarkovTracker/issues/1455)) ([5d37920](https://github.com/tarkovtracker-org/TarkovTracker/commit/5d3792005f2e850be0a6820353289aff23c76e2d))
* **settings:** stabilize anchor scrolling ([#1487](https://github.com/tarkovtracker-org/TarkovTracker/issues/1487)) ([0af3e7b](https://github.com/tarkovtracker-org/TarkovTracker/commit/0af3e7b7962c3aec42f2f8b879e4dbab8da4b456))
* **maps:** use actual quest reputation rewards ([#1484](https://github.com/tarkovtracker-org/TarkovTracker/issues/1484)) ([0995d80](https://github.com/tarkovtracker-org/TarkovTracker/commit/0995d80fedb93d64c5baf00f6f67c1c74c6da6ad))
* **maps:** use exit glyph for shared extracts ([#1475](https://github.com/tarkovtracker-org/TarkovTracker/issues/1475)) ([49f9c23](https://github.com/tarkovtracker-org/TarkovTracker/commit/49f9c23531e11b70047e7b4431f5c0e1aef39d1c))
* **ui:** use Tarkov badges across game mode pickers ([#1521](https://github.com/tarkovtracker-org/TarkovTracker/issues/1521)) ([1e473b1](https://github.com/tarkovtracker-org/TarkovTracker/commit/1e473b10bb405d9e108c0eed2713f887804722c8))
* **settings:** wrap long API token names on mobile ([#1556](https://github.com/tarkovtracker-org/TarkovTracker/issues/1556)) ([de4c4e7](https://github.com/tarkovtracker-org/TarkovTracker/commit/de4c4e70cd480dacce95f6a2b51da5403b03ca39))


### Features

* **hideout:** add an interactive station map ([#1559](https://github.com/tarkovtracker-org/TarkovTracker/issues/1559)) ([4c8fd02](https://github.com/tarkovtracker-org/TarkovTracker/commit/4c8fd02fd9a6d33309ceb7c42a933523261e6bf2))
* **stash-import:** add conservative sell advice ([#1506](https://github.com/tarkovtracker-org/TarkovTracker/issues/1506)) ([468d2e8](https://github.com/tarkovtracker-org/TarkovTracker/commit/468d2e88ffea93ab40dbf6350a83420ae383beaa))
* **needed-items:** add inline FIR and non-FIR tracking ([#1474](https://github.com/tarkovtracker-org/TarkovTracker/issues/1474)) ([69e8af0](https://github.com/tarkovtracker-org/TarkovTracker/commit/69e8af083cb7f3c4578f160f6a5eef666f971ed0))
* **diagnostics:** add private aggregate progress collector ([#1463](https://github.com/tarkovtracker-org/TarkovTracker/issues/1463)) ([e914d37](https://github.com/tarkovtracker-org/TarkovTracker/commit/e914d37871c48079fa06dd3824475e44f1ff078a))
* **profile:** add shareable player handles ([#1537](https://github.com/tarkovtracker-org/TarkovTracker/issues/1537)) ([ef7541b](https://github.com/tarkovtracker-org/TarkovTracker/commit/ef7541bbcd95db4771c37d041c0f088c6fc30540))
* **resources:** add the Season 2 modifier planner ([#1545](https://github.com/tarkovtracker-org/TarkovTracker/issues/1545)) ([073893a](https://github.com/tarkovtracker-org/TarkovTracker/commit/073893aaab1e3aa77a28161b65e21a1ae0f3241b))
* **maps:** color objective markers by quest or objective type ([#1442](https://github.com/tarkovtracker-org/TarkovTracker/issues/1442)) ([f908548](https://github.com/tarkovtracker-org/TarkovTracker/commit/f9085484fd03455cdacebdc3b557ced197fdb836))
* **dashboard:** compact trader progress and autosave standing ([#1555](https://github.com/tarkovtracker-org/TarkovTracker/issues/1555)) ([bab9c89](https://github.com/tarkovtracker-org/TarkovTracker/commit/bab9c89964b60caf5c384832cafac9b4b50e7fad))
* **maps:** filter quests by trader reputation ([#1480](https://github.com/tarkovtracker-org/TarkovTracker/issues/1480)) ([4bd173d](https://github.com/tarkovtracker-org/TarkovTracker/commit/4bd173d84ed3323cc2eb8bda20c82c6e6f39fa85))
* **needed-items:** import reviewed stash screenshots locally ([#1464](https://github.com/tarkovtracker-org/TarkovTracker/issues/1464)) ([8864430](https://github.com/tarkovtracker-org/TarkovTracker/commit/8864430c6a598677764ce1e1458a19270c256db4))
* **profile:** let players change their handle ([#1542](https://github.com/tarkovtracker-org/TarkovTracker/issues/1542)) ([46511d1](https://github.com/tarkovtracker-org/TarkovTracker/commit/46511d1c5b908298eb69a0c5851334d2dd632598))
* **settings:** let players restore superseded progress from Recovery copies ([#1451](https://github.com/tarkovtracker-org/TarkovTracker/issues/1451)) ([8baf983](https://github.com/tarkovtracker-org/TarkovTracker/commit/8baf983ca766020046671b4d581e384a266bdd8b))
* load one game strings table per language ([#1503](https://github.com/tarkovtracker-org/TarkovTracker/issues/1503)) ([e08063a](https://github.com/tarkovtracker-org/TarkovTracker/commit/e08063a1ac679989dbbd154bf857a9814c07c22a))
* **seo:** make hideout station requirements crawlable ([#1498](https://github.com/tarkovtracker-org/TarkovTracker/issues/1498)) ([c040b81](https://github.com/tarkovtracker-org/TarkovTracker/commit/c040b81507fe345441d2e7ba9cf86e85a2967d4c))
* **seo:** make the needed-items checklist crawlable and link the quest sync guide ([#1494](https://github.com/tarkovtracker-org/TarkovTracker/issues/1494)) ([2a4e4e0](https://github.com/tarkovtracker-org/TarkovTracker/commit/2a4e4e0a6a4237a3ca3821b11fe9fb04ad83b870))
* **settings:** merge debug exports into one bug report file ([#1450](https://github.com/tarkovtracker-org/TarkovTracker/issues/1450)) ([90373c0](https://github.com/tarkovtracker-org/TarkovTracker/commit/90373c08658a62401c7ffd3a8f7c8271bfe70070))
* precompute and verify neutral game-data catalogs ([#1499](https://github.com/tarkovtracker-org/TarkovTracker/issues/1499)) ([2691390](https://github.com/tarkovtracker-org/TarkovTracker/commit/26913902980d9990199b69c00000a4ab59a7ff6a))
* **profile:** recognize supporters and active subscribers ([#1553](https://github.com/tarkovtracker-org/TarkovTracker/issues/1553)) ([6b2f9d7](https://github.com/tarkovtracker-org/TarkovTracker/commit/6b2f9d710cf959d4a8fe3abd80b093ce6d1372fa))
* **ui:** redesign the responsive app bar ([#1538](https://github.com/tarkovtracker-org/TarkovTracker/issues/1538)) ([d3f91be](https://github.com/tarkovtracker-org/TarkovTracker/commit/d3f91beb13bd87767f445233996a8c2b870742bf))
* **ui:** refresh the sidebar icons and navigation layout ([#1536](https://github.com/tarkovtracker-org/TarkovTracker/issues/1536)) ([0f98fc8](https://github.com/tarkovtracker-org/TarkovTracker/commit/0f98fc8a262f50ef85cbfdc0074a1e2e4a45ddae))
* **settings:** reuse compact faction picker in settings and sidebar ([#1526](https://github.com/tarkovtracker-org/TarkovTracker/issues/1526)) ([11f48be](https://github.com/tarkovtracker-org/TarkovTracker/commit/11f48be092c5be4dbec9d4528a5c737d919a58e5))
* **maps:** show and copy game coordinates under the cursor ([#1477](https://github.com/tarkovtracker-org/TarkovTracker/issues/1477)) ([5750302](https://github.com/tarkovtracker-org/TarkovTracker/commit/57503028f73c0f3729922b8461d53c1ff97d9ba9))
* **settings:** show API token activity and quota usage ([#1543](https://github.com/tarkovtracker-org/TarkovTracker/issues/1543)) ([9561577](https://github.com/tarkovtracker-org/TarkovTracker/commit/95615779ad4170a573e0ad93d13c5786c411739f))
* **sidebar:** show prestige and tidy the profile controls ([#1554](https://github.com/tarkovtracker-org/TarkovTracker/issues/1554)) ([0fb58bc](https://github.com/tarkovtracker-org/TarkovTracker/commit/0fb58bc9d15e28640f30f30d9837e5bd850e1105))
* **drawer:** show Tarkov game mode badges ([#1516](https://github.com/tarkovtracker-org/TarkovTracker/issues/1516)) ([607d19b](https://github.com/tarkovtracker-org/TarkovTracker/commit/607d19b5b8720b59e092050e162e08ec025eea03))
* **stash-import:** show the detected item beside the selected match ([#1479](https://github.com/tarkovtracker-org/TarkovTracker/issues/1479)) ([887e722](https://github.com/tarkovtracker-org/TarkovTracker/commit/887e72293cba7817abceb528a8c299ffd7091024))
* **tasks:** streamline quest requirements and rewards ([#1539](https://github.com/tarkovtracker-org/TarkovTracker/issues/1539)) ([6460d16](https://github.com/tarkovtracker-org/TarkovTracker/commit/6460d160d7068b187ccad13a4b2c11c2bff4181b))
* **seasonal:** sync Season 2 modifier plans to accounts ([#1581](https://github.com/tarkovtracker-org/TarkovTracker/issues/1581)) ([efbb692](https://github.com/tarkovtracker-org/TarkovTracker/commit/efbb6922b0684fdfb59e9b253fba61232571df6f))
* **needed-items:** unify views into Items/Needs with one entry design ([#1466](https://github.com/tarkovtracker-org/TarkovTracker/issues/1466)) ([86063bf](https://github.com/tarkovtracker-org/TarkovTracker/commit/86063bf6d263fa9771b2675644304bce2c2e6503))


### Performance Improvements

* **team:** avoid duplicate roster reads on startup ([#1565](https://github.com/tarkovtracker-org/TarkovTracker/issues/1565)) ([a4c76eb](https://github.com/tarkovtracker-org/TarkovTracker/commit/a4c76eb8c81bd6e6bdbdd139aae6802cfa04a647))
* **items:** avoid full-only work in items-lite cache misses ([#1434](https://github.com/tarkovtracker-org/TarkovTracker/issues/1434)) ([4a73556](https://github.com/tarkovtracker-org/TarkovTracker/commit/4a73556190e457670a0b9321927c02bd86f6bf3e))
* **catalog:** precompute compact objective counts ([#1515](https://github.com/tarkovtracker-org/TarkovTracker/issues/1515)) ([b976199](https://github.com/tarkovtracker-org/TarkovTracker/commit/b976199ae3f2f2c510413f41401b077f3f083fd3))
* prepare public Twitch config for edge caching ([#1509](https://github.com/tarkovtracker-org/TarkovTracker/issues/1509)) ([81fe74f](https://github.com/tarkovtracker-org/TarkovTracker/commit/81fe74f636a78a98469697f96f381da1c6ba670e))
* **catalog:** reuse verified gzip for item catalogs ([#1520](https://github.com/tarkovtracker-org/TarkovTracker/issues/1520)) ([758f63e](https://github.com/tarkovtracker-org/TarkovTracker/commit/758f63e4bc1c5c08edea47fbae19dc42fa545d92))
* reuse verified gzip for task catalogs ([#1546](https://github.com/tarkovtracker-org/TarkovTracker/issues/1546)) ([b1e84d0](https://github.com/tarkovtracker-org/TarkovTracker/commit/b1e84d0277da257867a6dfa6b432abcab69b7785))
* **catalog:** stream verified gzip for warm strings requests ([#1518](https://github.com/tarkovtracker-org/TarkovTracker/issues/1518)) ([02adfef](https://github.com/tarkovtracker-org/TarkovTracker/commit/02adfefeb87bdb3c7aed256a3c4897d0fc099b53))

# [1.90.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.89.0...v1.90.0) (2026-11-14)


### Bug Fixes

* **maps:** drop bundled extract rules now that the overlay serves them ([#1421](https://github.com/tarkovtracker-org/TarkovTracker/issues/1421)) ([4717180](https://github.com/tarkovtracker-org/TarkovTracker/commit/4717180fc2661788df6f6b1d22535b0c7db0394c))
* gate account deletion before billing cutover ([#1429](https://github.com/tarkovtracker-org/TarkovTracker/issues/1429)) ([e38f86d](https://github.com/tarkovtracker-org/TarkovTracker/commit/e38f86d958fda42f1dddf7130b35a9fe0138f2b0))
* handle HEAD on every Tarkov data route ([#1425](https://github.com/tarkovtracker-org/TarkovTracker/issues/1425)) ([472d4cc](https://github.com/tarkovtracker-org/TarkovTracker/commit/472d4cce33af1d3a694db6c69e2dd1b68ad76801))
* **maps:** hide outlines of zones smaller than their icon ([#1419](https://github.com/tarkovtracker-org/TarkovTracker/issues/1419)) ([71de132](https://github.com/tarkovtracker-org/TarkovTracker/commit/71de1320e7402c3ba9417f95fd95d6ae33fa9ea6))
* **maps:** honor the Show Extracts by Default setting on task maps ([#1414](https://github.com/tarkovtracker-org/TarkovTracker/issues/1414)) ([d1495d8](https://github.com/tarkovtracker-org/TarkovTracker/commit/d1495d82ec2d2386313698e6c3ee5df719c804b2))
* **data:** prevent stale HTML in Tarkov API cache ([#1417](https://github.com/tarkovtracker-org/TarkovTracker/issues/1417)) ([d2a83aa](https://github.com/tarkovtracker-org/TarkovTracker/commit/d2a83aa9a050cf9d8a6e1f3e9593b9165ad0c496))
* **precompute:** recognize inactive task identity ledger ([#1390](https://github.com/tarkovtracker-org/TarkovTracker/issues/1390)) ([935e90d](https://github.com/tarkovtracker-org/TarkovTracker/commit/935e90d897a78fdb7548f9adc4c37dc307df72d9))
* **maps:** remember hidden extract, transit and spawn layers ([#1416](https://github.com/tarkovtracker-org/TarkovTracker/issues/1416)) ([b47e12c](https://github.com/tarkovtracker-org/TarkovTracker/commit/b47e12c52c18ac3b0b93d36ec3fb37ff9f83564d))
* **data:** serve uncached JSON headers for clearance HEAD requests ([#1420](https://github.com/tarkovtracker-org/TarkovTracker/issues/1420)) ([d213278](https://github.com/tarkovtracker-org/TarkovTracker/commit/d21327803445fd1329ecdfbfa640754618cbafb3))
* **security:** verify protected Crowdin credential scope ([#1426](https://github.com/tarkovtracker-org/TarkovTracker/issues/1426)) ([23952e6](https://github.com/tarkovtracker-org/TarkovTracker/commit/23952e67b155196c4ca67c8461dbcf11c1f56305))


### Features

* **maps:** add floor guidance and extract requirements ([#1401](https://github.com/tarkovtracker-org/TarkovTracker/issues/1401)) ([e14312a](https://github.com/tarkovtracker-org/TarkovTracker/commit/e14312a7e5824f45550c72329ecbde4e20f5c470))
* **maps:** add transit location toggle ([#1399](https://github.com/tarkovtracker-org/TarkovTracker/issues/1399)) ([2460c39](https://github.com/tarkovtracker-org/TarkovTracker/commit/2460c39fe3dbabf0b4e3bd31808c17cbe774f85b))
* **maps:** serve extract requirements from the data overlay ([#1409](https://github.com/tarkovtracker-org/TarkovTracker/issues/1409)) ([6eba630](https://github.com/tarkovtracker-org/TarkovTracker/commit/6eba630514285faab0c55ce2027fa6771eedaae1))
* **tasks:** show static time-gate durations ([#1424](https://github.com/tarkovtracker-org/TarkovTracker/issues/1424)) ([6f9dbd6](https://github.com/tarkovtracker-org/TarkovTracker/commit/6f9dbd6b78261b05b7c726140ba68706f8eb7dfe))
* surface Storyline next steps and unlock guidance ([#1418](https://github.com/tarkovtracker-org/TarkovTracker/issues/1418)) ([052b379](https://github.com/tarkovtracker-org/TarkovTracker/commit/052b379451c4247f6bf9e6a71881d077073a7dc9))

# [1.89.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.88.0...v1.89.0) (2026-11-06)


### Bug Fixes

* **tasks:** preserve trader gates and missing-quest log recovery ([#1381](https://github.com/tarkovtracker-org/TarkovTracker/issues/1381)) ([f87896b](https://github.com/tarkovtracker-org/TarkovTracker/commit/f87896bf4d399f91adaa73172fb01844bb26f99b))
* **tasks:** show full accepted-item pools for sell objectives ([#1384](https://github.com/tarkovtracker-org/TarkovTracker/issues/1384)) ([0910c9a](https://github.com/tarkovtracker-org/TarkovTracker/commit/0910c9a367e228eb02535a90414f55a194728e40))
* **security:** unblock vetted advisory updates without dropping cooldown ([#1370](https://github.com/tarkovtracker-org/TarkovTracker/issues/1370)) ([82751e5](https://github.com/tarkovtracker-org/TarkovTracker/commit/82751e51d8b93ee6d66fd367a251ed3763e40de0))


### Features

* **progress:** preserve task identity across placeholder replacements ([#1385](https://github.com/tarkovtracker-org/TarkovTracker/issues/1385)) ([d5da9f3](https://github.com/tarkovtracker-org/TarkovTracker/commit/d5da9f30510b398075bdcad7b9c736d5f67ae063))
* **tasks:** track weapon build parts on task cards ([#1382](https://github.com/tarkovtracker-org/TarkovTracker/issues/1382)) ([3554af3](https://github.com/tarkovtracker-org/TarkovTracker/commit/3554af39fc4bbca4cb0e95cf3d54091c66373292))

# [1.88.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.87.0...v1.88.0) (2026-10-29)


### Bug Fixes

* **db:** close default EXECUTE on new postgres functions ([#1322](https://github.com/tarkovtracker-org/TarkovTracker/issues/1322)) ([2394695](https://github.com/tarkovtracker-org/TarkovTracker/commit/23946958c0dba07945d0379ae296b263ec29a816))
* **dashboard:** exclude ineligible follow-ups from Up next counts ([#1296](https://github.com/tarkovtracker-org/TarkovTracker/issues/1296)) ([a06e4b9](https://github.com/tarkovtracker-org/TarkovTracker/commit/a06e4b90aa5d87158eadf56e9421ee6e125ff09b))
* **needed-items:** fix count-control sizing and unify requirement labels ([#1297](https://github.com/tarkovtracker-org/TarkovTracker/issues/1297)) ([49d887f](https://github.com/tarkovtracker-org/TarkovTracker/commit/49d887faf6f75ec92b4411a22f013d6833b2330f))
* **tasks:** keep linked tasks focused after query cleanup ([#1313](https://github.com/tarkovtracker-org/TarkovTracker/issues/1313)) ([3f3f4da](https://github.com/tarkovtracker-org/TarkovTracker/commit/3f3f4da2d9cbf4800c881d4a1d466be83a1242fb))
* **backup:** keep recovery archive imports responsive ([#1283](https://github.com/tarkovtracker-org/TarkovTracker/issues/1283)) ([b9ebb79](https://github.com/tarkovtracker-org/TarkovTracker/commit/b9ebb7918a49c862aafcfae5c2a11753d1ece4a9))
* **supabase:** move client definer RPCs out of the exposed schema ([#1325](https://github.com/tarkovtracker-org/TarkovTracker/issues/1325)) ([3099d64](https://github.com/tarkovtracker-org/TarkovTracker/commit/3099d649e0e23f2e4cdc83e975dc838abffc224d))
* **tooling:** preserve embedded whitespace and split blank-line scanners ([#1285](https://github.com/tarkovtracker-org/TarkovTracker/issues/1285)) ([c506626](https://github.com/tarkovtracker-org/TarkovTracker/commit/c50662635fbfcfb494f63930e0b6b3b83f4269fe))
* protect production precompute credential boundary ([#1213](https://github.com/tarkovtracker-org/TarkovTracker/issues/1213)) ([57d7151](https://github.com/tarkovtracker-org/TarkovTracker/commit/57d7151d41866eefcb5f30dfac75ba92cea1503f))
* **import:** reject invalid cumulative profile XP ([#1233](https://github.com/tarkovtracker-org/TarkovTracker/issues/1233)) ([20699b3](https://github.com/tarkovtracker-org/TarkovTracker/commit/20699b34e8ed02ba63fe9e91b3b3561e55ab1894))
* reject unsafe database observer privileges comprehensively ([#1209](https://github.com/tarkovtracker-org/TarkovTracker/issues/1209)) ([439929b](https://github.com/tarkovtracker-org/TarkovTracker/commit/439929b70628f301bc21bd4292be33d5a6a9b115))
* **changelog:** restore 100% coverage of release-highlight helpers ([#1273](https://github.com/tarkovtracker-org/TarkovTracker/issues/1273)) ([5990201](https://github.com/tarkovtracker-org/TarkovTracker/commit/599020121bb47d422b9682314f8ab8b319c99d4d))
* **import:** select EFT log modes, quest states, and reset history ([#1232](https://github.com/tarkovtracker-org/TarkovTracker/issues/1232)) ([88819a5](https://github.com/tarkovtracker-org/TarkovTracker/commit/88819a51d2cd5cc63c9c6fc82c85d889b2fbc725))
* **settings:** stabilize the level hint during metadata loading ([#1253](https://github.com/tarkovtracker-org/TarkovTracker/issues/1253)) ([1666615](https://github.com/tarkovtracker-org/TarkovTracker/commit/1666615dcbc9638c3eee40979737e684cda6272c))
* **sync:** support large modes and recover rejected progress saves ([#1301](https://github.com/tarkovtracker-org/TarkovTracker/issues/1301)) ([d55ceb3](https://github.com/tarkovtracker-org/TarkovTracker/commit/d55ceb3596a0ef6f96ed8fc1216d66412dc69c36))


### Features

* **tasks:** explain trader tier progression requirements ([#1307](https://github.com/tarkovtracker-org/TarkovTracker/issues/1307)) ([bcb223d](https://github.com/tarkovtracker-org/TarkovTracker/commit/bcb223dc11032d2210707655d83f826e3f29d9a7))
* **needed-items:** hide objectives of hidden tasks ([#1308](https://github.com/tarkovtracker-org/TarkovTracker/issues/1308)) ([856a5ad](https://github.com/tarkovtracker-org/TarkovTracker/commit/856a5ad84413d5195c5d86063bfebf120fcab96b))
* **tasks:** keep Graph discoverable on narrow screens ([#1295](https://github.com/tarkovtracker-org/TarkovTracker/issues/1295)) ([02afae7](https://github.com/tarkovtracker-org/TarkovTracker/commit/02afae78e9dc5c76014792d2ff14933a5ee0ceae))
* **tasks:** let users hide tasks from task lists ([#1303](https://github.com/tarkovtracker-org/TarkovTracker/issues/1303)) ([2d36030](https://github.com/tarkovtracker-org/TarkovTracker/commit/2d36030ad924649d7757c537f089bd78fd08bf23))
* **tasks:** link story objective requirements to the storyline ([#1319](https://github.com/tarkovtracker-org/TarkovTracker/issues/1319)) ([1843402](https://github.com/tarkovtracker-org/TarkovTracker/commit/184340298920745cb4fd756be8875d32006a0ebe))
* **dashboard:** make the support banner stand out and reach more users ([#1315](https://github.com/tarkovtracker-org/TarkovTracker/issues/1315)) ([ba5e0eb](https://github.com/tarkovtracker-org/TarkovTracker/commit/ba5e0eb74e120f5e66120cbee3243400d7d78bdc))
* **dashboard:** merge progress, migration, and changelog into one bar ([#1317](https://github.com/tarkovtracker-org/TarkovTracker/issues/1317)) ([dd1d369](https://github.com/tarkovtracker-org/TarkovTracker/commit/dd1d36911da7bd9952e990335c38265477c72609))
* **dashboard:** replace next-actions hero with compact Up next list ([#1286](https://github.com/tarkovtracker-org/TarkovTracker/issues/1286)) ([9132d3a](https://github.com/tarkovtracker-org/TarkovTracker/commit/9132d3a8990018b86d236655ccc0185089d21b88))
* **tasks:** section the trader view by in-game task group ([#1321](https://github.com/tarkovtracker-org/TarkovTracker/issues/1321)) ([711ec77](https://github.com/tarkovtracker-org/TarkovTracker/commit/711ec7787c97741406bf18dd8346dabf2a7be12c))
* **ui:** share one status tab bar across Tasks, Needed Items, and Hideout ([#1224](https://github.com/tarkovtracker-org/TarkovTracker/issues/1224)) ([3208cd3](https://github.com/tarkovtracker-org/TarkovTracker/commit/3208cd399c1aa7cd5d0f43f5c6ab814979b339d4))
* **tasks:** show task card requirements in one plain-language surface ([#1298](https://github.com/tarkovtracker-org/TarkovTracker/issues/1298)) ([63a0415](https://github.com/tarkovtracker-org/TarkovTracker/commit/63a0415c28c91b651e607ac3dbfa8d6cafe71407))
* **tasks:** simplify task card actions and spacing ([#1309](https://github.com/tarkovtracker-org/TarkovTracker/issues/1309)) ([37cdbea](https://github.com/tarkovtracker-org/TarkovTracker/commit/37cdbea56d322d763652dc24bd6faabd55054001))
* **ui:** split task filters from settings and share them across pages ([#1222](https://github.com/tarkovtracker-org/TarkovTracker/issues/1222)) ([78088a6](https://github.com/tarkovtracker-org/TarkovTracker/commit/78088a6d948e1f62852b2bf0bd6d887d55a3c4f8))
* **tasks:** switch task views from header tabs again ([#1220](https://github.com/tarkovtracker-org/TarkovTracker/issues/1220)) ([f7067d9](https://github.com/tarkovtracker-org/TarkovTracker/commit/f7067d9600f4b16786fac915e8664d92c4803ad2))


### Performance Improvements

* **cache:** reuse serialized responses on cold misses ([#1247](https://github.com/tarkovtracker-org/TarkovTracker/issues/1247)) ([6f9cbf8](https://github.com/tarkovtracker-org/TarkovTracker/commit/6f9cbf89a43568d0965b8cad642508796db4d950))
* **data:** reuse validated precomputed response bytes ([#1276](https://github.com/tarkovtracker-org/TarkovTracker/issues/1276)) ([f00fe92](https://github.com/tarkovtracker-org/TarkovTracker/commit/f00fe92f8bea5c528796a7a0eba698b9b191efde))
* **cache:** stream cached lite item responses ([#1236](https://github.com/tarkovtracker-org/TarkovTracker/issues/1236)) ([c6f59f4](https://github.com/tarkovtracker-org/TarkovTracker/commit/c6f59f439e5690c7462c4c03e7c9273c8f5c0a7c))
* **cache:** stream final task catalog responses ([#1251](https://github.com/tarkovtracker-org/TarkovTracker/issues/1251)) ([aa69ec4](https://github.com/tarkovtracker-org/TarkovTracker/commit/aa69ec43b6a289ae9697c16ab296e439a2ccd3aa))

# [1.87.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.86.0...v1.87.0) (2026-10-13)


### Bug Fixes

* bound client log uploads before Pages buffering ([#1212](https://github.com/tarkovtracker-org/TarkovTracker/issues/1212)) ([927b20b](https://github.com/tarkovtracker-org/TarkovTracker/commit/927b20bda02eae54918546e97589342f797f23d7))
* **recovery:** bound device archive entry count ([#1203](https://github.com/tarkovtracker-org/TarkovTracker/issues/1203)) ([4a10e05](https://github.com/tarkovtracker-org/TarkovTracker/commit/4a10e0599144df823f4c640bacb7fb377bbd6fad))
* **maps:** draw locked task markers under the Locked and All filters ([#1211](https://github.com/tarkovtracker-org/TarkovTracker/issues/1211)) ([9bf9790](https://github.com/tarkovtracker-org/TarkovTracker/commit/9bf9790186bfc95beb829e2c05759a3930877034))
* invalidate task undo across account and mode changes ([#1208](https://github.com/tarkovtracker-org/TarkovTracker/issues/1208)) ([f09db5a](https://github.com/tarkovtracker-org/TarkovTracker/commit/f09db5adaa0b45324eacadd495a993e629fe1089))
* **tasks:** lock tasks of traders unlocked by a task reward ([#1214](https://github.com/tarkovtracker-org/TarkovTracker/issues/1214)) ([8beb521](https://github.com/tarkovtracker-org/TarkovTracker/commit/8beb5213ccdb43da5a228ce8c1643161e07ed58c))
* **debug:** omit query and fragment values from exports ([#1204](https://github.com/tarkovtracker-org/TarkovTracker/issues/1204)) ([a1b6c89](https://github.com/tarkovtracker-org/TarkovTracker/commit/a1b6c8975daae6c1f8e18791f3047f83ba5d5cd4))
* **analytics:** sanitize OAuth URLs and tracker defaults ([#1205](https://github.com/tarkovtracker-org/TarkovTracker/issues/1205)) ([97f9fd6](https://github.com/tarkovtracker-org/TarkovTracker/commit/97f9fd6357e358eef3b48b4a2a11cd602b085b53))


### Features

* **settings:** add a validated Current Level editor ([#1210](https://github.com/tarkovtracker-org/TarkovTracker/issues/1210)) ([2fad08b](https://github.com/tarkovtracker-org/TarkovTracker/commit/2fad08b63c4bd979dec21f144305cc218cbfc4e8))

# [1.86.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.85.0...v1.86.0) (2026-10-13)


### Bug Fixes

* **maps:** accept null extract factions and keep static extract name keys ([#995](https://github.com/tarkovtracker-org/TarkovTracker/issues/995)) ([4822bfe](https://github.com/tarkovtracker-org/TarkovTracker/commit/4822bfe8e42578c32cd05f7b16e53b302db23c01)), closes [#980](https://github.com/tarkovtracker-org/TarkovTracker/issues/980)
* **app:** allowlist upstream item and wiki links before rendering ([#997](https://github.com/tarkovtracker-org/TarkovTracker/issues/997)) ([a982850](https://github.com/tarkovtracker-org/TarkovTracker/commit/a98285059d56feaf3b0cd31d802889ce4f2c91e2))
* **tasks:** apply initial route search immediately ([#1120](https://github.com/tarkovtracker-org/TarkovTracker/issues/1120)) ([d2ba9b2](https://github.com/tarkovtracker-org/TarkovTracker/commit/d2ba9b28fc19972268f543961c53cc7e96d86c71))
* **supporter:** apply one-time payments atomically by payment identity ([#1148](https://github.com/tarkovtracker-org/TarkovTracker/issues/1148)) ([5ddedb0](https://github.com/tarkovtracker-org/TarkovTracker/commit/5ddedb03aeaf3dd17f0d8ec7a36911db02bb94fb))
* **overlay:** authenticate private overlay fetches with a scoped token ([#1157](https://github.com/tarkovtracker-org/TarkovTracker/issues/1157)) ([00017bc](https://github.com/tarkovtracker-org/TarkovTracker/commit/00017bca0fdfcffcabd3020210982cc7e5e0d114))
* **tooling:** avoid Windows design lint filename collision ([#1062](https://github.com/tarkovtracker-org/TarkovTracker/issues/1062)) ([1e7d00c](https://github.com/tarkovtracker-org/TarkovTracker/commit/1e7d00cb5dc3200997d77826097f47f9a1773c80))
* **supporter:** bank one-time days during subscriptions ([#1150](https://github.com/tarkovtracker-org/TarkovTracker/issues/1150)) ([13bfb02](https://github.com/tarkovtracker-org/TarkovTracker/commit/13bfb022b3cdc70a6f632eb954c32eb1d8b65b4b))
* **app:** bound browser log import resources ([#1013](https://github.com/tarkovtracker-org/TarkovTracker/issues/1013)) ([a39ff0f](https://github.com/tarkovtracker-org/TarkovTracker/commit/a39ff0f0522586e3bf5228bcb8b8676574d3dea9))
* **db:** bound per-mode task availability confirmations ([#1008](https://github.com/tarkovtracker-org/TarkovTracker/issues/1008)) ([859cbc0](https://github.com/tarkovtracker-org/TarkovTracker/commit/859cbc061b12506a56a567be928466426a57dc2e))
* **changelog:** canonicalize cached request counts ([#1201](https://github.com/tarkovtracker-org/TarkovTracker/issues/1201)) ([cb21568](https://github.com/tarkovtracker-org/TarkovTracker/commit/cb21568c4fb4aa8c7bd6a440a2f52cd959fb4cb2))
* **api:** cap stored API update task lists ([#992](https://github.com/tarkovtracker-org/TarkovTracker/issues/992)) ([18cc4aa](https://github.com/tarkovtracker-org/TarkovTracker/commit/18cc4aa723c40f06259e48e760b7900394f09375))
* **sync:** choose startup merge policy per mode ([#1087](https://github.com/tarkovtracker-org/TarkovTracker/issues/1087)) ([f01d343](https://github.com/tarkovtracker-org/TarkovTracker/commit/f01d343745a72482601c7bdfbddb7ecc9edb6173))
* **sync:** compare exact captured payloads ([#1118](https://github.com/tarkovtracker-org/TarkovTracker/issues/1118)) ([56e24b1](https://github.com/tarkovtracker-org/TarkovTracker/commit/56e24b14e4939f066672bc82e6e8e4dcf6246831))
* **i18n:** complete shared language selection and switch guards ([#1130](https://github.com/tarkovtracker-org/TarkovTracker/issues/1130)) ([3e5cab4](https://github.com/tarkovtracker-org/TarkovTracker/commit/3e5cab49c9f1d01480548377916ac551c70eaa87))
* **twitch:** eliminate unnecessary embed polling ([#1194](https://github.com/tarkovtracker-org/TarkovTracker/issues/1194)) ([ddbe909](https://github.com/tarkovtracker-org/TarkovTracker/commit/ddbe909e172c50e08dbaf58bbd4d1a8f14b230c7))
* enforce explicit storyline trader unlock gates ([#1198](https://github.com/tarkovtracker-org/TarkovTracker/issues/1198)) ([d743b5c](https://github.com/tarkovtracker-org/TarkovTracker/commit/d743b5ca916dd5d0a7468b6ace29a1442290604b))
* **ui:** fit public pages at phone widths without sideways scrolling ([#1088](https://github.com/tarkovtracker-org/TarkovTracker/issues/1088)) ([e87769d](https://github.com/tarkovtracker-org/TarkovTracker/commit/e87769d89a6fa8c60234bd9777d672b294364732))
* **checks:** ignore stale build leftovers in contracts owner check ([#1154](https://github.com/tarkovtracker-org/TarkovTracker/issues/1154)) ([813df17](https://github.com/tarkovtracker-org/TarkovTracker/commit/813df1719b8d253a07a89f7f53bf3ab708ad3f13))
* **cache:** include current non-task admin purge keys ([#1184](https://github.com/tarkovtracker-org/TarkovTracker/issues/1184)) ([dbc4ba6](https://github.com/tarkovtracker-org/TarkovTracker/commit/dbc4ba6a2c90ff4f40ba2d8d4c045c7ab4991e3d))
* **app:** inline prerendered payloads, await supporter auth, unlink json.tarkov.dev root ([#1049](https://github.com/tarkovtracker-org/TarkovTracker/issues/1049)) ([a815b14](https://github.com/tarkovtracker-org/TarkovTracker/commit/a815b143903ec4a6bb9f47c1f1a03d5b683d2f33)), closes [#1040](https://github.com/tarkovtracker-org/TarkovTracker/issues/1040) [#989](https://github.com/tarkovtracker-org/TarkovTracker/issues/989)
* **metadata:** join seasonal perk metadata with overlay effects ([#1171](https://github.com/tarkovtracker-org/TarkovTracker/issues/1171)) ([8cbdc55](https://github.com/tarkovtracker-org/TarkovTracker/commit/8cbdc554cb45c0dbddd446685eb2a22cdc245a68))
* **tasks:** keep a tab picked during search temporary ([#1192](https://github.com/tarkovtracker-org/TarkovTracker/issues/1192)) ([48952fb](https://github.com/tarkovtracker-org/TarkovTracker/commit/48952fb087b6b0bf4d08f1561caa8fa744e5728b))
* **sync:** keep API level decreases after browser reconciliation ([#1078](https://github.com/tarkovtracker-org/TarkovTracker/issues/1078)) ([5ca6670](https://github.com/tarkovtracker-org/TarkovTracker/commit/5ca667023d483ec82167e6624df56b388c855ac7))
* **settings:** keep deep-linked mobile tabs below the app bar ([#1071](https://github.com/tarkovtracker-org/TarkovTracker/issues/1071)) ([6a0c59b](https://github.com/tarkovtracker-org/TarkovTracker/commit/6a0c59bf8fdf96d660ce39ed2727d6aa711e8412))
* **maps:** keep floor controls clear of the toolbar ([#1058](https://github.com/tarkovtracker-org/TarkovTracker/issues/1058)) ([adbef2a](https://github.com/tarkovtracker-org/TarkovTracker/commit/adbef2acf94db1ac8baad850fadcb9bed6e33ee4))
* **activity:** keep manual task actions out of the feed ([#1106](https://github.com/tarkovtracker-org/TarkovTracker/issues/1106)) ([1f10c4a](https://github.com/tarkovtracker-org/TarkovTracker/commit/1f10c4a97095d3ed9f1c4cf81d7019bc527d7a5d))
* keep mobile Settings tabs visible below the app bar ([#1059](https://github.com/tarkovtracker-org/TarkovTracker/issues/1059)) ([02e20e2](https://github.com/tarkovtracker-org/TarkovTracker/commit/02e20e2946c8d2c3e7f4d6dc08e5785a210112fa))
* **api:** keep progress saves when a Tarkov UID is linked elsewhere ([#1009](https://github.com/tarkovtracker-org/TarkovTracker/issues/1009)) ([049390c](https://github.com/tarkovtracker-org/TarkovTracker/commit/049390cb3c009c29486c937ee9f1d6cee5ae398c))
* **settings:** keep progression controls within narrow cards ([#1056](https://github.com/tarkovtracker-org/TarkovTracker/issues/1056)) ([732034c](https://github.com/tarkovtracker-org/TarkovTracker/commit/732034c4e87bf1027642ac60928f7ec7c1dce1dc))
* **progress:** keep saves available during Realtime outages ([#1188](https://github.com/tarkovtracker-org/TarkovTracker/issues/1188)) ([e6f67f2](https://github.com/tarkovtracker-org/TarkovTracker/commit/e6f67f260c5e68ce1465b4dc1946caa8f1c7a05f))
* **tasks:** keep task story gates and Tour story objectives in sync ([#993](https://github.com/tarkovtracker-org/TarkovTracker/issues/993)) ([b18b605](https://github.com/tarkovtracker-org/TarkovTracker/commit/b18b60506db0a654533dda6640dfe5070569b2cc))
* **database:** make client table grants and defaults explicit ([#1134](https://github.com/tarkovtracker-org/TarkovTracker/issues/1134)) ([35ffee6](https://github.com/tarkovtracker-org/TarkovTracker/commit/35ffee6d125312933feab007c0a238e50d2420d6))
* **i18n:** make i18n:check report only breakage and unused keys ([#1036](https://github.com/tarkovtracker-org/TarkovTracker/issues/1036)) ([c3085e9](https://github.com/tarkovtracker-org/TarkovTracker/commit/c3085e95c3f1500d5f30d79a01bbe52b12c85497))
* **team:** make leave and kick cooldowns survive team disband ([#1031](https://github.com/tarkovtracker-org/TarkovTracker/issues/1031)) ([cef5b66](https://github.com/tarkovtracker-org/TarkovTracker/commit/cef5b66d166297e5a612a67f0dd77460ce9e3dfb)), closes [#646](https://github.com/tarkovtracker-org/TarkovTracker/issues/646)
* **security:** patch handlebars and escape evaluated repro literals ([#1160](https://github.com/tarkovtracker-org/TarkovTracker/issues/1160)) ([55768b7](https://github.com/tarkovtracker-org/TarkovTracker/commit/55768b71760e63505bb1a431fff0304651df9a28))
* **seo:** polish Discord previews and validate every page ([#1125](https://github.com/tarkovtracker-org/TarkovTracker/issues/1125)) ([e7f12b5](https://github.com/tarkovtracker-org/TarkovTracker/commit/e7f12b59817c7a03c69f717006b223adce52d790))
* **api:** prepare Pages legacy address retirement ([#1163](https://github.com/tarkovtracker-org/TarkovTracker/issues/1163)) ([a5a2a69](https://github.com/tarkovtracker-org/TarkovTracker/commit/a5a2a69c31a99355c9ef494c06382f84bce85089))
* **progress:** preserve guest modes across resets and concurrent edits ([#1129](https://github.com/tarkovtracker-org/TarkovTracker/issues/1129)) ([77aa17f](https://github.com/tarkovtracker-org/TarkovTracker/commit/77aa17f26a563881221b934ae00e9838f4ce343e))
* **ui:** preserve Needed Items source tab accessible names ([#1053](https://github.com/tarkovtracker-org/TarkovTracker/issues/1053)) ([1a85acc](https://github.com/tarkovtracker-org/TarkovTracker/commit/1a85acc9632b4a61e1e61fdd1871af0e82e09dbf)), closes [#1045](https://github.com/tarkovtracker-org/TarkovTracker/issues/1045)
* **app:** preserve progress clocks across initialization retries ([#1010](https://github.com/tarkovtracker-org/TarkovTracker/issues/1010)) ([1fe5b00](https://github.com/tarkovtracker-org/TarkovTracker/commit/1fe5b00bb101ea6150c75a0db6fcd2603b9b8dba))
* **sync:** prevent cross-tab progress overwrites ([#1077](https://github.com/tarkovtracker-org/TarkovTracker/issues/1077)) ([b49b951](https://github.com/tarkovtracker-org/TarkovTracker/commit/b49b9512cc2943877bb74a6293f5461326a420ef))
* **cache:** purge current task-rewards catalog keys ([#1185](https://github.com/tarkovtracker-org/TarkovTracker/issues/1185)) ([6f64af3](https://github.com/tarkovtracker-org/TarkovTracker/commit/6f64af3ee39aa4fc976ccc18dc9ab482c52e858a))
* **discord:** rate-limit discord-role-sync and discord-unlink ([#1113](https://github.com/tarkovtracker-org/TarkovTracker/issues/1113)) ([dd31e4e](https://github.com/tarkovtracker-org/TarkovTracker/commit/dd31e4e212c713c3f53124ee46ed114b3bd0377a))
* **import:** read coherent EFT task snapshots ([#1161](https://github.com/tarkovtracker-org/TarkovTracker/issues/1161)) ([ae1b935](https://github.com/tarkovtracker-org/TarkovTracker/commit/ae1b935e68aeab13bc6e3e03dd7a877259ec7454))
* **billing:** recover incomplete Stripe webhook deliveries ([#1121](https://github.com/tarkovtracker-org/TarkovTracker/issues/1121)) ([abb4e9b](https://github.com/tarkovtracker-org/TarkovTracker/commit/abb4e9b1a8abb9fa0f8807a909d009926db8c236))
* **app:** reference json.tarkov.dev without linking its 404 root ([#989](https://github.com/tarkovtracker-org/TarkovTracker/issues/989)) ([96d3c19](https://github.com/tarkovtracker-org/TarkovTracker/commit/96d3c19fb4c5213e381fd1698feccc3bd848f587))
* **api:** reject non-numeric active season responses in the gateway ([#1004](https://github.com/tarkovtracker-org/TarkovTracker/issues/1004)) ([f2ad088](https://github.com/tarkovtracker-org/TarkovTracker/commit/f2ad088f44fd090df475888450cf863fafed9dee))
* **api:** reject unavailable progress rule catalogs ([#1119](https://github.com/tarkovtracker-org/TarkovTracker/issues/1119)) ([ce6a358](https://github.com/tarkovtracker-org/TarkovTracker/commit/ce6a3587f113cd599a3b98dd31f6309edf5b8367))
* **app:** render the parsed URL for trusted game links ([#1003](https://github.com/tarkovtracker-org/TarkovTracker/issues/1003)) ([42d1c29](https://github.com/tarkovtracker-org/TarkovTracker/commit/42d1c2989aa094e8a9112551fd0c168a640455da))
* **teams:** require 12+ character join codes on team creation ([#1114](https://github.com/tarkovtracker-org/TarkovTracker/issues/1114)) ([94af958](https://github.com/tarkovtracker-org/TarkovTracker/commit/94af9585f72973e641f24f27929aa4d049cde2f6))
* **api:** retain bounded token accounting for Worker lifetime ([#1123](https://github.com/tarkovtracker-org/TarkovTracker/issues/1123)) ([a5c7e03](https://github.com/tarkovtracker-org/TarkovTracker/commit/a5c7e03a3716069e82a0b0e5472ee518ba7213e7))
* **log-audit:** retain only known structural tokens ([#1206](https://github.com/tarkovtracker-org/TarkovTracker/issues/1206)) ([bd250bb](https://github.com/tarkovtracker-org/TarkovTracker/commit/bd250bb8a797c300e923fefcacc64f0a9e27ef01))
* **db:** retry failed account deletions in Postgres ([#1110](https://github.com/tarkovtracker-org/TarkovTracker/issues/1110)) ([60eddb6](https://github.com/tarkovtracker-org/TarkovTracker/commit/60eddb6aec750243978ccc0e633d670267ddb94d))
* **precompute:** retry transient Cloudflare KV write failures ([#1117](https://github.com/tarkovtracker-org/TarkovTracker/issues/1117)) ([d0e4ea9](https://github.com/tarkovtracker-org/TarkovTracker/commit/d0e4ea97811c4b4ab2e4d679681b5dc66cbe8932))
* **metadata:** revalidate catalogs after cached startup ([#1193](https://github.com/tarkovtracker-org/TarkovTracker/issues/1193)) ([f05fcff](https://github.com/tarkovtracker-org/TarkovTracker/commit/f05fcff564861d8e51be34e292458a6ec57a1497))
* **storyline:** reveal the selected chapter in the vertical rail ([#1187](https://github.com/tarkovtracker-org/TarkovTracker/issues/1187)) ([695e3d0](https://github.com/tarkovtracker-org/TarkovTracker/commit/695e3d0ebb2541365ff5bd5082ed94947e9b5041))
* **log-import:** scan account evidence in linear time ([#1202](https://github.com/tarkovtracker-org/TarkovTracker/issues/1202)) ([a91085b](https://github.com/tarkovtracker-org/TarkovTracker/commit/a91085b9b15503350b63e312544501b980acbfeb))
* **tasks:** search every status while a query is active ([#1190](https://github.com/tarkovtracker-org/TarkovTracker/issues/1190)) ([01f86ea](https://github.com/tarkovtracker-org/TarkovTracker/commit/01f86ea10962d83c4a0988272e116587eabcea49))
* **app:** send only changed modes in progress syncs ([#990](https://github.com/tarkovtracker-org/TarkovTracker/issues/990)) ([cf91a4d](https://github.com/tarkovtracker-org/TarkovTracker/commit/cf91a4d90ab39b4718cea74426ddcb8109de5b61))
* **eft-logs:** separate imports by game account ([#1149](https://github.com/tarkovtracker-org/TarkovTracker/issues/1149)) ([b343906](https://github.com/tarkovtracker-org/TarkovTracker/commit/b343906cae80fd9125318c6f800e91b1704fc35e))
* **api:** share cached display-name resolution across progress routes ([#1076](https://github.com/tarkovtracker-org/TarkovTracker/issues/1076)) ([a62b6d9](https://github.com/tarkovtracker-org/TarkovTracker/commit/a62b6d9ced71a2165112ec6d0111ce89eb98c295))
* **progress:** share completion-triggered failure edges ([#1122](https://github.com/tarkovtracker-org/TarkovTracker/issues/1122)) ([b06ae0f](https://github.com/tarkovtracker-org/TarkovTracker/commit/b06ae0f6393b870f690d67a05a25bbfc56a0b528))
* **app:** simplify supporter policy overview ([#1012](https://github.com/tarkovtracker-org/TarkovTracker/issues/1012)) ([709ca49](https://github.com/tarkovtracker-org/TarkovTracker/commit/709ca49734933d9560e13486441b936bc187153e))
* **review:** stop on usage limits and require explicit retry ([#1107](https://github.com/tarkovtracker-org/TarkovTracker/issues/1107)) ([35a9376](https://github.com/tarkovtracker-org/TarkovTracker/commit/35a9376d193b41427728d65c9e30617d19343564))
* **app:** stop repeating language-independent requests on locale switch ([#1066](https://github.com/tarkovtracker-org/TarkovTracker/issues/1066)) ([056bf4a](https://github.com/tarkovtracker-org/TarkovTracker/commit/056bf4a65981704afba160f6895823d6467a7683))
* **settings:** stop stale tab navigations overriding rapid selections ([#1068](https://github.com/tarkovtracker-org/TarkovTracker/issues/1068)) ([1aae80c](https://github.com/tarkovtracker-org/TarkovTracker/commit/1aae80ce6c7f33a769625b6f8aeb6e9e5dcc486c))
* **storyline:** stripe timeline rows and move chapter unlocks to header ([#1196](https://github.com/tarkovtracker-org/TarkovTracker/issues/1196)) ([f5abed2](https://github.com/tarkovtracker-org/TarkovTracker/commit/f5abed2423e7ef2c5cfee88621abf1a7e8406824))
* **progress:** use transactional browser progress authority ([#1152](https://github.com/tarkovtracker-org/TarkovTracker/issues/1152)) ([46b2db1](https://github.com/tarkovtracker-org/TarkovTracker/commit/46b2db1ecbe85804bd36ff45681e18274b478fe7))
* **storyline:** use verified stage unlocks instead of guessed reward timing ([#1186](https://github.com/tarkovtracker-org/TarkovTracker/issues/1186)) ([d34f12c](https://github.com/tarkovtracker-org/TarkovTracker/commit/d34f12ca6df8ba55522b80f76939c29794404bd5))


### Features

* **progress:** add inactive committed recovery export ([#1126](https://github.com/tarkovtracker-org/TarkovTracker/issues/1126)) ([10503ae](https://github.com/tarkovtracker-org/TarkovTracker/commit/10503aef555acd7857b066d283f4019ea14586ce))
* **progress:** add profile-keyed game profile storage (schema only) ([#1151](https://github.com/tarkovtracker-org/TarkovTracker/issues/1151)) ([e4c70b2](https://github.com/tarkovtracker-org/TarkovTracker/commit/e4c70b2b79d4b9dc3ae32b35cbcefccb8e8f42f5))
* **app:** automate retention and revoke chargeback benefits ([#987](https://github.com/tarkovtracker-org/TarkovTracker/issues/987)) ([9d253b3](https://github.com/tarkovtracker-org/TarkovTracker/commit/9d253b33a5f959a58d4460e8b7da238a97b3fc11))
* **supporter:** dashboard support banner and supporter page cleanup ([#1137](https://github.com/tarkovtracker-org/TarkovTracker/issues/1137)) ([b9ba66a](https://github.com/tarkovtracker-org/TarkovTracker/commit/b9ba66a8b686fc3edeaf78784815545f6d85a3f3))
* **storyline:** derive read-only tutorial completion baseline ([#1191](https://github.com/tarkovtracker-org/TarkovTracker/issues/1191)) ([43a7e17](https://github.com/tarkovtracker-org/TarkovTracker/commit/43a7e17520178ed790883fcc682224e94cc676e5))
* **i18n:** enable Japanese UI locale ([#1035](https://github.com/tarkovtracker-org/TarkovTracker/issues/1035)) ([d1e6b41](https://github.com/tarkovtracker-org/TarkovTracker/commit/d1e6b414fb2d5c451aa19bae1ac43f40eb6bb2fc))
* **prestige:** enable prestige for PvE mode ([#1116](https://github.com/tarkovtracker-org/TarkovTracker/issues/1116)) ([a5b9509](https://github.com/tarkovtracker-org/TarkovTracker/commit/a5b95094a3e15e1434ce115b9b898b9b863b3db8))
* **storyline:** group optional objectives by captured parent ([#1189](https://github.com/tarkovtracker-org/TarkovTracker/issues/1189)) ([a4fc9c2](https://github.com/tarkovtracker-org/TarkovTracker/commit/a4fc9c2b3c7fb32bc1f1f7ab74d5318adf813ad7))
* **storyline:** in-game style chapter rail with a full-width chapter view ([#1182](https://github.com/tarkovtracker-org/TarkovTracker/issues/1182)) ([8b47f18](https://github.com/tarkovtracker-org/TarkovTracker/commit/8b47f18eee89bd1ac74990e5c3be5ed56b81943f))
* **app:** prepare browser clearance for internal Tarkov data ([#978](https://github.com/tarkovtracker-org/TarkovTracker/issues/978)) ([d1f88ea](https://github.com/tarkovtracker-org/TarkovTracker/commit/d1f88ea86e85944fe341cc2c3e0e9aeed3aba22b))
* **seo:** prerender public HTML and compact route previews ([#1040](https://github.com/tarkovtracker-org/TarkovTracker/issues/1040)) ([7daa9e4](https://github.com/tarkovtracker-org/TarkovTracker/commit/7daa9e4a99325587779036d94b1740805633eac5))
* **search:** replace the omnibar modal with an inline app-bar search ([#1199](https://github.com/tarkovtracker-org/TarkovTracker/issues/1199)) ([3729a1a](https://github.com/tarkovtracker-org/TarkovTracker/commit/3729a1afe8940fa7252405a3afe0bce93e4a66de))
* **api:** side-effect-free PvP/PvE progress backfill helper ([#1032](https://github.com/tarkovtracker-org/TarkovTracker/issues/1032)) ([76a8ff2](https://github.com/tarkovtracker-org/TarkovTracker/commit/76a8ff2ad649174f325a2b226cfca212e3e9365f)), closes [#1028](https://github.com/tarkovtracker-org/TarkovTracker/issues/1028) [#1028](https://github.com/tarkovtracker-org/TarkovTracker/issues/1028)
* **dashboard:** slim progress summary and explain trader unlocks ([#1164](https://github.com/tarkovtracker-org/TarkovTracker/issues/1164)) ([fd8a6f2](https://github.com/tarkovtracker-org/TarkovTracker/commit/fd8a6f29fc39065ae09aed3ab02760217f79882a))
* **team:** stage seven-day expiry for owner-only teams ([#1165](https://github.com/tarkovtracker-org/TarkovTracker/issues/1165)) ([8d46db2](https://github.com/tarkovtracker-org/TarkovTracker/commit/8d46db2d2c8f186d9a41dc13617ad362aa357cd8))
* **tasks:** support task-group counter derivations ([#1200](https://github.com/tarkovtracker-org/TarkovTracker/issues/1200)) ([dcfc2ec](https://github.com/tarkovtracker-org/TarkovTracker/commit/dcfc2ec9167be7f06f5d9bcb250d17dcaf867ded))
* **progress:** surface retained older-tab recovery copies ([#1167](https://github.com/tarkovtracker-org/TarkovTracker/issues/1167)) ([23ac433](https://github.com/tarkovtracker-org/TarkovTracker/commit/23ac433b53c9396235aa1ef83080a509b62de8f5))
* **supporter:** time-limit new one-time contribution perks ([#1139](https://github.com/tarkovtracker-org/TarkovTracker/issues/1139)) ([0b6c736](https://github.com/tarkovtracker-org/TarkovTracker/commit/0b6c736913832daaf8e4cebf5d2fa4fd43572878))
* **tasks:** views as routes, trader filter, one-row toolbar ([#1195](https://github.com/tarkovtracker-org/TarkovTracker/issues/1195)) ([c705312](https://github.com/tarkovtracker-org/TarkovTracker/commit/c7053126e5fc0093ca884eea5c0e38354ae7ccf2))

# [1.85.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.84.1...v1.85.0) (2026-09-29)


### Bug Fixes

* **app:** gate server-variable tasks until confirmed available in-game ([#979](https://github.com/tarkovtracker-org/TarkovTracker/issues/979)) ([09a5b34](https://github.com/tarkovtracker-org/TarkovTracker/commit/09a5b344fe2790d400923f5329a02bf26d080f18))


### Features

* **tasks:** derive trader-tier counters from the overlay registry ([#981](https://github.com/tarkovtracker-org/TarkovTracker/issues/981)) ([be9ab5e](https://github.com/tarkovtracker-org/TarkovTracker/commit/be9ab5e7b2d380c89d541ffffb1ef2cf3560d07f))
* **maps:** hide quests from the Tasks map (raid planning) ([#968](https://github.com/tarkovtracker-org/TarkovTracker/issues/968)) ([3952819](https://github.com/tarkovtracker-org/TarkovTracker/commit/39528194e12d10c1384eead0b4480dcbf484cb3f)), closes [#730](https://github.com/tarkovtracker-org/TarkovTracker/issues/730) [#918](https://github.com/tarkovtracker-org/TarkovTracker/issues/918) [#918](https://github.com/tarkovtracker-org/TarkovTracker/issues/918)
* **maps:** support overlay extract additions and add Lighthouse landing stage extract ([#980](https://github.com/tarkovtracker-org/TarkovTracker/issues/980)) ([f1233dc](https://github.com/tarkovtracker-org/TarkovTracker/commit/f1233dc1d47c82e33bf77d813bff3d56f420cb67))

## [1.84.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.84.0...v1.84.1) (2026-09-28)


### Bug Fixes

* honor E-string backslash escapes in migration preflight ([#957](https://github.com/tarkovtracker-org/TarkovTracker/issues/957)) ([278bd5a](https://github.com/tarkovtracker-org/TarkovTracker/commit/278bd5ab1961981ec09432aaf6554e13817ebe17))
* **api:** preserve active API task update state ([#966](https://github.com/tarkovtracker-org/TarkovTracker/issues/966)) ([c02fe9b](https://github.com/tarkovtracker-org/TarkovTracker/commit/c02fe9bbd034322476de5e3caed43cc92a937535))
* **supabase:** revoke excessive client table privileges ([#962](https://github.com/tarkovtracker-org/TarkovTracker/issues/962)) ([f05c233](https://github.com/tarkovtracker-org/TarkovTracker/commit/f05c233a1ddf5a27e06ede937c4a2250d783b28d))

# [1.84.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.83.5...v1.84.0) (2026-09-27)


### Features

* **ui:** show the build commit next to the footer version ([#952](https://github.com/tarkovtracker-org/TarkovTracker/issues/952)) ([2b9bc86](https://github.com/tarkovtracker-org/TarkovTracker/commit/2b9bc86133117a34dd5ca982e6387cdb6ad42891))

## [1.83.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.83.4...v1.83.5) (2026-09-27)


### Bug Fixes

* **app:** show only player-facing changes in the changelog ([#950](https://github.com/tarkovtracker-org/TarkovTracker/issues/950)) ([e20ccf4](https://github.com/tarkovtracker-org/TarkovTracker/commit/e20ccf42a7b43bb51b4b7de28e998132b529021b)), closes [#n](https://github.com/tarkovtracker-org/TarkovTracker/issues/n)

## [1.83.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.83.3...v1.83.4) (2026-09-27)


### Bug Fixes

* restore production observer grant evidence and ACL preflight ([#954](https://github.com/tarkovtracker-org/TarkovTracker/issues/954)) ([e217df9](https://github.com/tarkovtracker-org/TarkovTracker/commit/e217df97166c508d63794fbee350bbc16d4d5a41))

## [1.83.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.83.2...v1.83.3) (2026-09-27)


### Bug Fixes

* **ci:** guard duplicate Codex review requests ([#948](https://github.com/tarkovtracker-org/TarkovTracker/issues/948)) ([dce7242](https://github.com/tarkovtracker-org/TarkovTracker/commit/dce724280dd507aba2fdec7d9712c3fe20d60cfa))

## [1.83.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.83.1...v1.83.2) (2026-09-27)


### Bug Fixes

* **api:** emit searchable quota and abuse rejection logs ([#949](https://github.com/tarkovtracker-org/TarkovTracker/issues/949)) ([7932be8](https://github.com/tarkovtracker-org/TarkovTracker/commit/7932be8079b5c59c6cccd9d8b983ab9910204f48))

## [1.83.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.83.0...v1.83.1) (2026-09-27)


### Bug Fixes

* **ci:** honor verified gates on unstable merge state ([#946](https://github.com/tarkovtracker-org/TarkovTracker/issues/946)) ([1e9c0d4](https://github.com/tarkovtracker-org/TarkovTracker/commit/1e9c0d4b2612deeaa1b034ed5865b721f55eca69))

# [1.83.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.82.8...v1.83.0) (2026-09-27)


### Features

* **maps:** list every objective under the cursor on overlapping markers ([#919](https://github.com/tarkovtracker-org/TarkovTracker/issues/919)) ([#944](https://github.com/tarkovtracker-org/TarkovTracker/issues/944)) ([5f9f898](https://github.com/tarkovtracker-org/TarkovTracker/commit/5f9f898af501ff65206b31fcb5d5d155fb5bb90a))

## [1.82.8](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.82.7...v1.82.8) (2026-09-27)


### Bug Fixes

* **app:** make Smart Fill distribute collected totals ([#867](https://github.com/tarkovtracker-org/TarkovTracker/issues/867)) ([#943](https://github.com/tarkovtracker-org/TarkovTracker/issues/943)) ([bd4f70b](https://github.com/tarkovtracker-org/TarkovTracker/commit/bd4f70b79f9a32ddff647d7a340fa0afbd93e43d))

## [1.82.7](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.82.6...v1.82.7) (2026-09-27)


### Bug Fixes

* **ci:** stabilize preview comment authorization ([#941](https://github.com/tarkovtracker-org/TarkovTracker/issues/941)) ([67b6812](https://github.com/tarkovtracker-org/TarkovTracker/commit/67b68125e7b7e21ca2dbddc16c02ce8de4c44606))

## [1.82.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.82.5...v1.82.6) (2026-09-26)


### Bug Fixes

* **app:** keep searched item totals free of pooled objectives ([#882](https://github.com/tarkovtracker-org/TarkovTracker/issues/882)) ([#942](https://github.com/tarkovtracker-org/TarkovTracker/issues/942)) ([04287b1](https://github.com/tarkovtracker-org/TarkovTracker/commit/04287b1e9a1726b23c5f91060bbac6c22c0b16ad))

## [1.82.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.82.4...v1.82.5) (2026-09-26)


### Bug Fixes

* **app:** rank buildable hideout needs before locked stations ([#940](https://github.com/tarkovtracker-org/TarkovTracker/issues/940)) ([ce67df4](https://github.com/tarkovtracker-org/TarkovTracker/commit/ce67df4f5bc7aa72d28d4b18d68ef6a6ef6ab288)), closes [#917](https://github.com/tarkovtracker-org/TarkovTracker/issues/917)

## [1.82.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.82.3...v1.82.4) (2026-09-26)


### Bug Fixes

* **server:** derive the outbound User-Agent from the deployment's app URL ([#914](https://github.com/tarkovtracker-org/TarkovTracker/issues/914)) ([cd48917](https://github.com/tarkovtracker-org/TarkovTracker/commit/cd489175ed71d988f63a75f96ce3d75f79bc4844))

## [1.82.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.82.2...v1.82.3) (2026-09-26)


### Bug Fixes

* **team:** make team-kick atomic via service-role-only kick_team RPC ([#938](https://github.com/tarkovtracker-org/TarkovTracker/issues/938)) ([578c067](https://github.com/tarkovtracker-org/TarkovTracker/commit/578c06777fa78713b2dcc724a9de5145f47b8794)), closes [#864](https://github.com/tarkovtracker-org/TarkovTracker/issues/864)

## [1.82.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.82.1...v1.82.2) (2026-09-26)


### Bug Fixes

* **app:** fence stale startup initialization across session transitions ([#937](https://github.com/tarkovtracker-org/TarkovTracker/issues/937)) ([15c9d83](https://github.com/tarkovtracker-org/TarkovTracker/commit/15c9d8376316937048a7ec61b2dec079f4c163ef))

## [1.82.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.82.0...v1.82.1) (2026-09-26)


### Bug Fixes

* **deps:** update devalue to patched 5.9.2 ([#935](https://github.com/tarkovtracker-org/TarkovTracker/issues/935)) ([609ac0f](https://github.com/tarkovtracker-org/TarkovTracker/commit/609ac0ffbd1ac50d63b0b04ade0d73746232c472))

# [1.82.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.81.6...v1.82.0) (2026-09-26)


### Features

* **ui:** link footer version to GitHub release notes ([#933](https://github.com/tarkovtracker-org/TarkovTracker/issues/933)) ([dbe8ffd](https://github.com/tarkovtracker-org/TarkovTracker/commit/dbe8ffd6f70cff8f77167cd883b8178418b1e146))

## [1.81.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.81.5...v1.81.6) (2026-09-26)


### Performance Improvements

* reduce Workers CPU for cached items and progress ([#932](https://github.com/tarkovtracker-org/TarkovTracker/issues/932)) ([8bfb4b1](https://github.com/tarkovtracker-org/TarkovTracker/commit/8bfb4b13dd75b9922275b986a50d2f40786022e5))

## [1.81.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.81.4...v1.81.5) (2026-09-26)


### Bug Fixes

* **preview:** keep repository identity through hourly reconciliation ([#931](https://github.com/tarkovtracker-org/TarkovTracker/issues/931)) ([f5d1f74](https://github.com/tarkovtracker-org/TarkovTracker/commit/f5d1f74cd19efd89c5070aa84c068aaa77ab8229))

## [1.81.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.81.3...v1.81.4) (2026-09-25)


### Bug Fixes

* **preview:** resolve fork pull requests by owner:branch head ([#928](https://github.com/tarkovtracker-org/TarkovTracker/issues/928)) ([55e0d0f](https://github.com/tarkovtracker-org/TarkovTracker/commit/55e0d0fcb3355708971eeacf98629435557f0f53))

## [1.81.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.81.2...v1.81.3) (2026-09-25)


### Bug Fixes

* **ui:** normalize needed-item inline count edits ([#896](https://github.com/tarkovtracker-org/TarkovTracker/issues/896)) ([eb23cfa](https://github.com/tarkovtracker-org/TarkovTracker/commit/eb23cfa5bf7560e2c9e91da5fc2a0abc167e8980))

## [1.81.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.81.1...v1.81.2) (2026-09-25)


### Bug Fixes

* **ci:** bind Preview Result to the PR head, not the regenerable test merge ([#924](https://github.com/tarkovtracker-org/TarkovTracker/issues/924)) ([74cc542](https://github.com/tarkovtracker-org/TarkovTracker/commit/74cc5420db6ea34bb912abef05a4dfd8fbb845e0)), closes [#916](https://github.com/tarkovtracker-org/TarkovTracker/issues/916)

## [1.81.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.81.0...v1.81.1) (2026-09-23)


### Bug Fixes

* **ci:** pass computed GitHub repository context to shadow planner ([#905](https://github.com/tarkovtracker-org/TarkovTracker/issues/905)) ([715266a](https://github.com/tarkovtracker-org/TarkovTracker/commit/715266a649f9b1691bc8b06f942fa55f4b9fda5c))

# [1.81.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.80.2...v1.81.0) (2026-09-23)


### Bug Fixes

* **ci:** bind preview gates to GitHub response fields ([#897](https://github.com/tarkovtracker-org/TarkovTracker/issues/897)) ([e33246c](https://github.com/tarkovtracker-org/TarkovTracker/commit/e33246c7c28a47d504441c4861e8ee3c4820481b))
* **release:** bind recovery preview evidence to the controller run behind the status ([b2ad626](https://github.com/tarkovtracker-org/TarkovTracker/commit/b2ad626da4c20ed6d774c4ac09f9cd98bb40001b))
* **preview:** bind staged-gate evidence to run-owned deployment artifacts ([3445986](https://github.com/tarkovtracker-org/TarkovTracker/commit/3445986b3865ff109e822881dfe8afe5d989b606))
* **preview:** exact ref match in the staged gate; assert cancellation ordering ([ca6c3cf](https://github.com/tarkovtracker-org/TarkovTracker/commit/ca6c3cf4db34b8228b04850d19c3eb9bf258fe3a))
* **preview:** read the run tree from head_commit.tree_id ([1ef4c0d](https://github.com/tarkovtracker-org/TarkovTracker/commit/1ef4c0db9d249dd5cbdfda7ec46a9417718b8faf))
* **preview:** report nothing when a superseded run is cancelled ([15fdb5f](https://github.com/tarkovtracker-org/TarkovTracker/commit/15fdb5f6db2b677dd416344579c3f21ddc3e9904))
* **release:** require the trusted workflow ref and correct job stream shape ([2a723ef](https://github.com/tarkovtracker-org/TarkovTracker/commit/2a723ef16482edbe89892ed2ae02c137314f1064)), closes [#891](https://github.com/tarkovtracker-org/TarkovTracker/issues/891)
* **ci:** stop echoing external deployment evidence into job logs ([8c2ecbd](https://github.com/tarkovtracker-org/TarkovTracker/commit/8c2ecbd7e452840a1a29f155696cba1c1978a89e))
* **preview:** verify dispatch-identity and tree claims; validate preview-required plans ([9c14255](https://github.com/tarkovtracker-org/TarkovTracker/commit/9c14255bfd2a4ba0e909bc52d5851c9f08e02c30))
* **release:** verify the controller result job behind recovery preview evidence ([8d8333a](https://github.com/tarkovtracker-org/TarkovTracker/commit/8d8333a053fd175b5af170596d52d56259fef9a9)), closes [#890](https://github.com/tarkovtracker-org/TarkovTracker/issues/890)


### Features

* **ci:** replace Cloudflare Git previews with an Actions-owned trusted controller ([44a3f0a](https://github.com/tarkovtracker-org/TarkovTracker/commit/44a3f0af3cdd272fc8509895558fe2b6ff0a848d))

## [1.80.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.80.1...v1.80.2) (2026-09-17)


### Bug Fixes

* **config:** load production observer environment safely ([#880](https://github.com/tarkovtracker-org/TarkovTracker/issues/880)) ([b667f16](https://github.com/tarkovtracker-org/TarkovTracker/commit/b667f1692ec8da029873d68b4c2a110782b510af))

## [1.80.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.80.0...v1.80.1) (2026-09-17)


### Bug Fixes

* **api:** share progress invalidation between app and gateway [CH-001] ([#876](https://github.com/tarkovtracker-org/TarkovTracker/issues/876)) ([0daf56c](https://github.com/tarkovtracker-org/TarkovTracker/commit/0daf56cc6d84bdfa121efc52bf528ae58f68abcf))

# [1.80.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.79.6...v1.80.0) (2026-09-17)


### Bug Fixes

* **supporter:** align advertised perks with current entitlements ([#873](https://github.com/tarkovtracker-org/TarkovTracker/issues/873)) ([dc8c3c6](https://github.com/tarkovtracker-org/TarkovTracker/commit/dc8c3c60436147b6e70f03186df76e80619e0566))
* **ci:** dispatch automation checks with the job token ([#863](https://github.com/tarkovtracker-org/TarkovTracker/issues/863)) ([8b2aa22](https://github.com/tarkovtracker-org/TarkovTracker/commit/8b2aa22e466a0a9a32e5c108ed24ead67c2fd356))
* **ci:** enforce validated automation and main freshness ([#862](https://github.com/tarkovtracker-org/TarkovTracker/issues/862)) ([48c2c82](https://github.com/tarkovtracker-org/TarkovTracker/commit/48c2c82fe1b946edb4c6f3e90b3a2619cfdf50b0))
* **ci:** report dispatched validation to branch rules ([#865](https://github.com/tarkovtracker-org/TarkovTracker/issues/865)) ([a8826b0](https://github.com/tarkovtracker-org/TarkovTracker/commit/a8826b0b0992f96f6255d2f531f1f74b1a92fb58))
* **team:** restore deployed atomic leave migration and handler ([#874](https://github.com/tarkovtracker-org/TarkovTracker/issues/874)) ([4d8128f](https://github.com/tarkovtracker-org/TarkovTracker/commit/4d8128f892b81c6d1b4ad9750283806387443c5c))
* **supabase:** restore the deployed team event authority migration ([#858](https://github.com/tarkovtracker-org/TarkovTracker/issues/858)) ([836e002](https://github.com/tarkovtracker-org/TarkovTracker/commit/836e002c9023bdb709fe8c551b5a08dd6696b937)), closes [#855](https://github.com/tarkovtracker-org/TarkovTracker/issues/855)


### Features

* **config:** report remote migration history through the prod-db observer ([#860](https://github.com/tarkovtracker-org/TarkovTracker/issues/860)) ([6944f71](https://github.com/tarkovtracker-org/TarkovTracker/commit/6944f71c72685b6eb15840cc8469c8ffe6e3d4ed))
* **api:** retire legacy /api/v2 routes from production ([#720](https://github.com/tarkovtracker-org/TarkovTracker/issues/720)) ([#859](https://github.com/tarkovtracker-org/TarkovTracker/issues/859)) ([461b1ea](https://github.com/tarkovtracker-org/TarkovTracker/commit/461b1eaf934ca3611470f4cbc6bbedab91f419a7))

## [1.79.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.79.5...v1.79.6) (2026-09-16)


### Performance Improvements

* **test:** run vitest files in parallel ([#852](https://github.com/tarkovtracker-org/TarkovTracker/issues/852)) ([9db1ad2](https://github.com/tarkovtracker-org/TarkovTracker/commit/9db1ad2fe8092d9ebecedf2a7386f35f2744c38b))

## [1.79.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.79.4...v1.79.5) (2026-09-16)


### Bug Fixes

* **app:** keep recoverable story marks and stop overstating route completion ([#855](https://github.com/tarkovtracker-org/TarkovTracker/issues/855)) ([d26dab8](https://github.com/tarkovtracker-org/TarkovTracker/commit/d26dab8bac1e454980072cf1c6ae690c9b172cf7))

## [1.79.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.79.3...v1.79.4) (2026-09-16)


### Bug Fixes

* **deps:** patch image processing and transitive security advisories ([#854](https://github.com/tarkovtracker-org/TarkovTracker/issues/854)) ([b8b781b](https://github.com/tarkovtracker-org/TarkovTracker/commit/b8b781b9882d329be0a18433a5296d3d1d845a35))

## [1.79.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.79.2...v1.79.3) (2026-09-16)


### Bug Fixes

* **app:** reconcile saved story objective ids with the published catalog ([#850](https://github.com/tarkovtracker-org/TarkovTracker/issues/850)) ([2db9a4f](https://github.com/tarkovtracker-org/TarkovTracker/commit/2db9a4fd21aaa43a3bef6f45f6f5d72875f1d5c0))

## [1.79.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.79.1...v1.79.2) (2026-09-16)


### Bug Fixes

* **ui:** consume the overlay story chapter branch contract ([#849](https://github.com/tarkovtracker-org/TarkovTracker/issues/849)) ([9da52e3](https://github.com/tarkovtracker-org/TarkovTracker/commit/9da52e36da3c8048e57eb3f9b8d4583872c75bb6))

## [1.79.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.79.0...v1.79.1) (2026-09-16)


### Bug Fixes

* **server:** import hasMaterializedProgress in profile route ([#848](https://github.com/tarkovtracker-org/TarkovTracker/issues/848)) ([cc3666d](https://github.com/tarkovtracker-org/TarkovTracker/commit/cc3666dc4e7e3194c2232434de5a8dc8452006da)), closes [#810](https://github.com/tarkovtracker-org/TarkovTracker/issues/810)

# [1.79.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.78.1...v1.79.0) (2026-09-15)


### Features

* **app:** add opt-in light theme with warm paper palette ([#102](https://github.com/tarkovtracker-org/TarkovTracker/issues/102)) ([eaeec13](https://github.com/tarkovtracker-org/TarkovTracker/commit/eaeec136c6a6c393bc2c4503d6bbdb99e6c980ae))

## [1.78.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.78.0...v1.78.1) (2026-09-10)

# [1.78.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.77.6...v1.78.0) (2026-09-10)


### Features

* **about:** split team directory out of credits into /about ([#839](https://github.com/tarkovtracker-org/TarkovTracker/issues/839)) ([0948142](https://github.com/tarkovtracker-org/TarkovTracker/commit/09481428d18cea3831ee19ed055ce1ab3b50a5fd)), closes [#707](https://github.com/tarkovtracker-org/TarkovTracker/issues/707)

## [1.77.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.77.5...v1.77.6) (2026-09-10)


### Bug Fixes

* stream large EFT log folders and archives ([#834](https://github.com/tarkovtracker-org/TarkovTracker/issues/834)) ([9b96d7f](https://github.com/tarkovtracker-org/TarkovTracker/commit/9b96d7ff59d852a167275ac74bdfa2f4487a96ab))
* **ci:** use valid Codecov comment layout separators ([#836](https://github.com/tarkovtracker-org/TarkovTracker/issues/836)) ([15920d2](https://github.com/tarkovtracker-org/TarkovTracker/commit/15920d2f139fe270ebfa0d2c437a3e3e98c17f4c))

## [1.77.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.77.4...v1.77.5) (2026-09-10)


### Bug Fixes

* **tasks:** block tasks whose declared gate cannot be interpreted ([#835](https://github.com/tarkovtracker-org/TarkovTracker/issues/835)) ([3879e95](https://github.com/tarkovtracker-org/TarkovTracker/commit/3879e952294fdb02c1eee892ef3f3a48b39fcf96)), closes [#727](https://github.com/tarkovtracker-org/TarkovTracker/issues/727)

## [1.77.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.77.3...v1.77.4) (2026-09-10)


### Bug Fixes

* **app:** keep the editions cache payload structured-cloneable ([#833](https://github.com/tarkovtracker-org/TarkovTracker/issues/833)) ([5088485](https://github.com/tarkovtracker-org/TarkovTracker/commit/50884857e215a5ebfd3b407a9529ea8b44c86e04))

## [1.77.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.77.2...v1.77.3) (2026-09-10)

## [1.77.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.77.1...v1.77.2) (2026-09-10)


### Bug Fixes

* **app:** unify progression and overlay in one v3 release ([#826](https://github.com/tarkovtracker-org/TarkovTracker/issues/826)) ([dbcad5b](https://github.com/tarkovtracker-org/TarkovTracker/commit/dbcad5be38e1f23aa9fbedbed336c821b1f22541))

## [1.77.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.77.0...v1.77.1) (2026-09-10)


### Bug Fixes

* **api:** align seasonal profile reads with database season ([#824](https://github.com/tarkovtracker-org/TarkovTracker/issues/824)) ([b8f1530](https://github.com/tarkovtracker-org/TarkovTracker/commit/b8f1530b2b4455787c034a5c76e90d29ff0f50f8))

# [1.77.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.76.7...v1.77.0) (2026-09-07)


### Features

* **needed-items:** search pooled quest objectives by any accepted item ([#819](https://github.com/tarkovtracker-org/TarkovTracker/issues/819)) ([255071a](https://github.com/tarkovtracker-org/TarkovTracker/commit/255071a335b48a8819f9e49d4300e4376140620d)), closes [#812](https://github.com/tarkovtracker-org/TarkovTracker/issues/812)

## [1.76.7](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.76.6...v1.76.7) (2026-09-07)


### Bug Fixes

* classify team creation membership races ([#820](https://github.com/tarkovtracker-org/TarkovTracker/issues/820)) ([c8add78](https://github.com/tarkovtracker-org/TarkovTracker/commit/c8add784a3632ea301d2e548d8aae7125ae5b35c))

## [1.76.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.76.5...v1.76.6) (2026-09-07)


### Bug Fixes

* **settings:** restore quest history across EFT log versions and modes ([#817](https://github.com/tarkovtracker-org/TarkovTracker/issues/817)) ([6d6abc1](https://github.com/tarkovtracker-org/TarkovTracker/commit/6d6abc1bcd1686ab4f6226a2146073a1b41cd290))

## [1.76.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.76.4...v1.76.5) (2026-09-07)


### Bug Fixes

* **app:** reduce Supabase realtime and transfer waste ([#810](https://github.com/tarkovtracker-org/TarkovTracker/issues/810)) ([ca5433a](https://github.com/tarkovtracker-org/TarkovTracker/commit/ca5433af5029e01d078de4db08d99f96ac887836))

## [1.76.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.76.3...v1.76.4) (2026-09-06)


### Bug Fixes

* **tasks:** stabilize initial cards and complete performance validation ([#809](https://github.com/tarkovtracker-org/TarkovTracker/issues/809)) ([e6da507](https://github.com/tarkovtracker-org/TarkovTracker/commit/e6da507e72e5eab49c4b59bee39ec27ba4bb11d0))

## [1.76.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.76.2...v1.76.3) (2026-09-06)


### Performance Improvements

* **tasks:** avoid premature rendering during startup ([#808](https://github.com/tarkovtracker-org/TarkovTracker/issues/808)) ([8f0c638](https://github.com/tarkovtracker-org/TarkovTracker/commit/8f0c63896ffa8df08d40df241474dcc0e21701c2)), closes [#444](https://github.com/tarkovtracker-org/TarkovTracker/issues/444)

## [1.76.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.76.1...v1.76.2) (2026-09-06)


### Bug Fixes

* **ci:** reuse validated main CI for releases ([#805](https://github.com/tarkovtracker-org/TarkovTracker/issues/805)) ([c3f2ab2](https://github.com/tarkovtracker-org/TarkovTracker/commit/c3f2ab271dfabb0332fb449314116c6c502d5b8b))

## [1.76.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.76.0...v1.76.1) (2026-09-06)


### Bug Fixes

* **api:** safely describe invalid progress states ([#803](https://github.com/tarkovtracker-org/TarkovTracker/issues/803)) ([d00f723](https://github.com/tarkovtracker-org/TarkovTracker/commit/d00f72323580663483c0aea21595c73657b29834))

# [1.76.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.75.4...v1.76.0) (2026-09-06)


### Features

* **tasks:** use compact cards with optional collapse and hidden rewards ([#781](https://github.com/tarkovtracker-org/TarkovTracker/issues/781)) ([63b0926](https://github.com/tarkovtracker-org/TarkovTracker/commit/63b09261aab6d50c846c01536ec02dae80899a0e))

## [1.75.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.75.3...v1.75.4) (2026-09-06)


### Bug Fixes

* **api:** bound profile reads and localize cache purge errors ([#802](https://github.com/tarkovtracker-org/TarkovTracker/issues/802)) ([0844256](https://github.com/tarkovtracker-org/TarkovTracker/commit/0844256ec4c9baf06e0bf2a5cb3124163afc83ab))

## [1.75.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.75.2...v1.75.3) (2026-09-06)


### Bug Fixes

* **ci:** preserve Nuxt context in Fallow audits ([#800](https://github.com/tarkovtracker-org/TarkovTracker/issues/800)) ([0befdd7](https://github.com/tarkovtracker-org/TarkovTracker/commit/0befdd748150e7152f21944b8f357a5c4a77e2e6))

## [1.75.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.75.1...v1.75.2) (2026-09-06)


### Bug Fixes

* harden auth and realtime resource usage ([#786](https://github.com/tarkovtracker-org/TarkovTracker/issues/786)) ([74c4ec2](https://github.com/tarkovtracker-org/TarkovTracker/commit/74c4ec2c27c2a8cdf03aefa4cd73788733b7eb0a))

## [1.75.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.75.0...v1.75.1) (2026-09-03)


### Bug Fixes

* **ci:** deploy the version-bump commit so the footer shows the real version ([#796](https://github.com/tarkovtracker-org/TarkovTracker/issues/796)) ([d35d533](https://github.com/tarkovtracker-org/TarkovTracker/commit/d35d5334b8bb704329152278e3928616252fa1f7))

# [1.75.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.74.1...v1.75.0) (2026-09-03)


### Features

* **maps:** split map requirements strip into pinned and active groups ([#748](https://github.com/tarkovtracker-org/TarkovTracker/issues/748)) ([c4704b1](https://github.com/tarkovtracker-org/TarkovTracker/commit/c4704b18674400059db2cd9c48aa4805aa4c95ac))

## [1.74.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.74.0...v1.74.1) (2026-08-30)


### Bug Fixes

* **supabase:** align migration history filename ([7c9f3ec](https://github.com/tarkovtracker-org/TarkovTracker/commit/7c9f3ece57b0e9a509f65ed91187e789c0301e96))

# [1.74.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.12...v1.74.0) (2026-08-30)


### Bug Fixes

* **team:** address PR review findings ([45f942c](https://github.com/tarkovtracker-org/TarkovTracker/commit/45f942c6bb9bc60b3f14177dbac637fb2d16edd1))
* **team:** align visibility row interaction states ([6b0f19a](https://github.com/tarkovtracker-org/TarkovTracker/commit/6b0f19a3aa6b8cee69260797ff788f7f41314af5))
* **team:** guard delayed membership cleanup ([03669a7](https://github.com/tarkovtracker-org/TarkovTracker/commit/03669a7cefe9e3c20ddf8764471e06f43b912281))
* **team:** harden collaboration page interactions ([3b2abbd](https://github.com/tarkovtracker-org/TarkovTracker/commit/3b2abbda8f0fea514e7ba2111a2f6a09d42f6463))
* **team:** ignore stale invite copy results ([37cc754](https://github.com/tarkovtracker-org/TarkovTracker/commit/37cc7540f45c4ca8430cae2dd94a4c1c8c0321a6))
* **team:** keep clipboard helper within audit limits ([26d2d7a](https://github.com/tarkovtracker-org/TarkovTracker/commit/26d2d7a3ad7e609bc90150ea020f095d3ba55053))


### Features

* **ui:** modernize Team collaboration page ([13db1d8](https://github.com/tarkovtracker-org/TarkovTracker/commit/13db1d8ecd06e708adc587908449802cadf5fd39))

## [1.73.12](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.11...v1.73.12) (2026-08-30)


### Bug Fixes

* **ui:** resolve shell contrast failures ([#780](https://github.com/tarkovtracker-org/TarkovTracker/issues/780)) ([9ad8d12](https://github.com/tarkovtracker-org/TarkovTracker/commit/9ad8d127077297ee36b5871eab77e778bab424d3))

## [1.73.11](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.10...v1.73.11) (2026-08-30)


### Bug Fixes

* **app:** clear exchanged OAuth callback code ([d6f7f92](https://github.com/tarkovtracker-org/TarkovTracker/commit/d6f7f9244a8cbc0a3bf092eec0251b12779121c5))
* **app:** make OAuth PKCE callback exchange explicit ([a936466](https://github.com/tarkovtracker-org/TarkovTracker/commit/a93646692e4ee91bf350b430e240dbefc52a3e4a))
* **app:** reset OAuth callback state after exchange ([21f9aaf](https://github.com/tarkovtracker-org/TarkovTracker/commit/21f9aaf38299a61f8277b0f2b561fb8e330ba04c))
* **app:** scope OAuth PKCE exchange to callback route and defer to ready ([521ddef](https://github.com/tarkovtracker-org/TarkovTracker/commit/521ddefec9aa226bd1046d17df710f6dfc6514b0))
* **app:** share the pending OAuth exchange across ready callers ([3c58493](https://github.com/tarkovtracker-org/TarkovTracker/commit/3c58493326dc5a8d6d461c96443203b26c5c8bd8))

## [1.73.10](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.9...v1.73.10) (2026-08-29)


### Bug Fixes

* **supabase:** secure team membership delete trigger ([e76bb68](https://github.com/tarkovtracker-org/TarkovTracker/commit/e76bb68880bb05a3e76ee7426bf89a9fffbaba65))

## [1.73.9](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.8...v1.73.9) (2026-08-29)


### Bug Fixes

* **test:** consolidate admin access coverage ([900ee96](https://github.com/tarkovtracker-org/TarkovTracker/commit/900ee9681dca8173417c8f5d51f3b5713d1ef169))
* **api:** harden admin error handling ([830eb37](https://github.com/tarkovtracker-org/TarkovTracker/commit/830eb374b5a022f9d051e0ab7e7fd80125757f10))
* **api:** normalize admin error payloads ([c824dc1](https://github.com/tarkovtracker-org/TarkovTracker/commit/c824dc12f14a05127954512d252843953230a20c))
* **test:** reduce admin error assertion duplication ([72c9c09](https://github.com/tarkovtracker-org/TarkovTracker/commit/72c9c0973671d9b4f9c7d9211f55d1b56f1f0683))
* **api:** return stable admin error codes ([92a72e9](https://github.com/tarkovtracker-org/TarkovTracker/commit/92a72e9e7856fb09ba0ec88c70ff8990405a8723))

## [1.73.8](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.7...v1.73.8) (2026-08-29)


### Bug Fixes

* **api:** harden token body parsing and clarify gameMode error ([d26a72b](https://github.com/tarkovtracker-org/TarkovTracker/commit/d26a72baa7adcd9d15f112e18a2d842aa59e9269))
* **api:** sync agent contract and split token-create handlers ([6980807](https://github.com/tarkovtracker-org/TarkovTracker/commit/69808072d66a9a7880f1b905d7822d8592b5bec2))
* **api:** validate token permissions in token-create ([fd717e1](https://github.com/tarkovtracker-org/TarkovTracker/commit/fd717e17f57616c9278fe3d5bf459eb4b0e0d41f)), closes [#620](https://github.com/tarkovtracker-org/TarkovTracker/issues/620)

## [1.73.7](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.6...v1.73.7) (2026-08-27)


### Bug Fixes

* **i18n:** localize map control help ([b82d812](https://github.com/tarkovtracker-org/TarkovTracker/commit/b82d812cdce9037c72f441327ba92c5e9dbb2eab))

## [1.73.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.5...v1.73.6) (2026-08-25)


### Bug Fixes

* **api:** harden account deletion concurrency ([#771](https://github.com/tarkovtracker-org/TarkovTracker/issues/771)) ([51d883b](https://github.com/tarkovtracker-org/TarkovTracker/commit/51d883bf8a130d99a3429ed5e9a6b417c9a86ddd))

## [1.73.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.4...v1.73.5) (2026-08-25)


### Bug Fixes

* **api:** modernize api-gateway runtime contract ([#767](https://github.com/tarkovtracker-org/TarkovTracker/issues/767)) ([b73fcc2](https://github.com/tarkovtracker-org/TarkovTracker/commit/b73fcc20b60b5169f48e1b1f9ee09567def18321))

## [1.73.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.3...v1.73.4) (2026-08-25)


### Bug Fixes

* **i18n:** add missing danger_zone confirm_instruction key ([9a52d94](https://github.com/tarkovtracker-org/TarkovTracker/commit/9a52d9411bcd3efb79b32f0671d570c2c0f2d9e2))

## [1.73.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.2...v1.73.3) (2026-08-25)


### Bug Fixes

* **api:** validate teamId as a UUID before the membership query ([#756](https://github.com/tarkovtracker-org/TarkovTracker/issues/756)) ([7da84f2](https://github.com/tarkovtracker-org/TarkovTracker/commit/7da84f224d174bcbca6a76130d38652e8bd3caa8))

## [1.73.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.1...v1.73.2) (2026-08-20)


### Bug Fixes

* **api:** reject non-HTTPS overlay redirect targets ([4c2b82d](https://github.com/tarkovtracker-org/TarkovTracker/commit/4c2b82ddc01e2543b0659341fffe3ab4b4431d4c))
* **api:** reject redirects on the streamer kappa overlay fetch ([8b6c05e](https://github.com/tarkovtracker-org/TarkovTracker/commit/8b6c05e5351c0947e5c4d94466b26e25b13b91eb))
* **api:** release overlay redirect bodies before the next hop ([82122aa](https://github.com/tarkovtracker-org/TarkovTracker/commit/82122aaf6889a16228775a9411194194a5ceab04))
* **api:** require HTTPS for overlay data ([de77ab6](https://github.com/tarkovtracker-org/TarkovTracker/commit/de77ab6f2d56f3753334482fc4a66c674bef8ae3))

## [1.73.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.73.0...v1.73.1) (2026-08-20)


### Bug Fixes

* **hideout:** handle EFT 1.1 currency requirements ([#754](https://github.com/tarkovtracker-org/TarkovTracker/issues/754)) ([cfcd82b](https://github.com/tarkovtracker-org/TarkovTracker/commit/cfcd82bf79207eb0e14abb8053249b2995ec0895))

# [1.73.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.72.2...v1.73.0) (2026-08-19)


### Bug Fixes

* **maps:** resolve SonarCloud findings in marks hash and colour test ([aaaac5e](https://github.com/tarkovtracker-org/TarkovTracker/commit/aaaac5e2d702f9dd71c639d7ae9c1780fe49b453))
* **maps:** sync objective chip prefs and harden legacy palette migration ([a8a7a0c](https://github.com/tarkovtracker-org/TarkovTracker/commit/a8a7a0c6195fbcc736e481d56d029058be273286))


### Features

* **maps:** add pinned marker colour and objective legend chips ([5e77b72](https://github.com/tarkovtracker-org/TarkovTracker/commit/5e77b72b5c8ab1b6483760cc526a05af4475b6df))

## [1.72.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.72.1...v1.72.2) (2026-08-16)


### Bug Fixes

* **app:** drop level trader requirements without a numeric level ([51dd545](https://github.com/tarkovtracker-org/TarkovTracker/commit/51dd545e29f2eab21a27daf45242fc5d5171ed3c))
* **app:** drop malformed overlay trader requirements and unstub fetch ([fbcb4d2](https://github.com/tarkovtracker-org/TarkovTracker/commit/fbcb4d258dfc5f687ebfae0998428bce38bd2f4a))
* **app:** drop non-finite trader level requirements in adapter ([0aad054](https://github.com/tarkovtracker-org/TarkovTracker/commit/0aad05474a6d1444c577dfd7f36c490787b5e560))
* **app:** reduce trader requirement and overlay URL complexity ([9d24823](https://github.com/tarkovtracker-org/TarkovTracker/commit/9d24823bae074f7db8383b0fe06cdd00ba8ddc7e))
* **app:** reject non-finite overlay trader level thresholds ([4bfa570](https://github.com/tarkovtracker-org/TarkovTracker/commit/4bfa570345ea9d6333a5c2991b78fe1b4c20df72))
* **app:** restore .env.example and commit-msg hook mode ([f8cb77d](https://github.com/tarkovtracker-org/TarkovTracker/commit/f8cb77dd6ae90a4cf00e5331e83a5f6d9bbd2051))
* **app:** set level on overlaid trader gates and split tasksAdd requirements ([a64fc4f](https://github.com/tarkovtracker-org/TarkovTracker/commit/a64fc4f8145d2349fd7c0477d89ff67c46e49b5c))
* **app:** split trader requirements by type for tasks and overlay patches ([8f6853f](https://github.com/tarkovtracker-org/TarkovTracker/commit/8f6853fa19d5c4157c5c3ae3884d9e35198deb56))

## [1.72.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.72.0...v1.72.1) (2026-08-16)


### Bug Fixes

* **admin:** add Twitch cache purge URL fallback and dedupe purge calls ([1e16aec](https://github.com/tarkovtracker-org/TarkovTracker/commit/1e16aec621c3b21f3be5c442f70d9c00e1dfbca2))
* **admin:** address Twitch cache-and-invalidate review findings ([1e099b7](https://github.com/tarkovtracker-org/TarkovTracker/commit/1e099b7fdb85f1ba38827026e2605b097914e554))
* **admin:** avoid duplicate Twitch saves ([4b1afd2](https://github.com/tarkovtracker-org/TarkovTracker/commit/4b1afd2e4ef863be4ca3906b0a2b83399a0d226c))
* **admin:** bound the purge route timeout above the edge fn worst case ([2e4a9b6](https://github.com/tarkovtracker-org/TarkovTracker/commit/2e4a9b619693693dbb8919d3bfa221a217bcbf4f))
* **admin:** bound Twitch config edge TTL to one hour ([dfff07a](https://github.com/tarkovtracker-org/TarkovTracker/commit/dfff07a4db54bd1b2a119b87471e452df8b12fbc))
* **admin:** bypass stale Twitch config cache ([fbcdd87](https://github.com/tarkovtracker-org/TarkovTracker/commit/fbcdd871edab48e76544eeb47d982cff5f2631dc))
* **admin:** clarify Twitch purge recovery ([1b22cf9](https://github.com/tarkovtracker-org/TarkovTracker/commit/1b22cf91f34c52030af5175893250c7e10b05a60))
* **admin:** close Twitch lifecycle races ([128e13a](https://github.com/tarkovtracker-org/TarkovTracker/commit/128e13ab3646dde555128f972556bddb8b1a761d))
* **admin:** complete Twitch cache hardening ([72e359c](https://github.com/tarkovtracker-org/TarkovTracker/commit/72e359cb59e69580e9c38b5861b94d8bc600bef5))
* **admin:** edge-cache promoted Twitch config with tag purge ([088e1ef](https://github.com/tarkovtracker-org/TarkovTracker/commit/088e1ef3ff68f17689c4bbf4391cd3bf31dac2f3))
* **admin:** harden long-lived Twitch config cache ([4b60a26](https://github.com/tarkovtracker-org/TarkovTracker/commit/4b60a26699a7acbee10c3b6081a171cc48f3e458))
* **admin:** harden Twitch cache synchronization ([cc27c95](https://github.com/tarkovtracker-org/TarkovTracker/commit/cc27c958575f427b530d81e6a55eae347b76b40e))
* **admin:** only require APP_URL for the Twitch tag-purge fallback ([d686c9b](https://github.com/tarkovtracker-org/TarkovTracker/commit/d686c9b69f42c1bea1cc413faabb915ec2fc8365))
* **admin:** register handled purge task ([0b870f1](https://github.com/tarkovtracker-org/TarkovTracker/commit/0b870f1e305974f422d25a0a3c4d9f50ea39d57c))

# [1.72.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.71.2...v1.72.0) (2026-08-16)


### Bug Fixes

* **maps:** carry floor across fullscreen map instances and persist help flag ([2d54e0a](https://github.com/tarkovtracker-org/TarkovTracker/commit/2d54e0a75b5ccafb3a75e972f6d91008a1929140))
* **maps:** keep fractional zoom when capturing and restoring map views ([2679e2a](https://github.com/tarkovtracker-org/TarkovTracker/commit/2679e2a8aca6852197812e08a042f726075a7e82))
* **tasks:** make the fullscreen map dialog safe for assistive tech ([18d509b](https://github.com/tarkovtracker-org/TarkovTracker/commit/18d509b56dbe9370e4df07f9ab8a1716dd3adf90))
* **maps:** mark map help as seen whenever the help popover opens ([53f2ade](https://github.com/tarkovtracker-org/TarkovTracker/commit/53f2ade4e9e02564edeb62562f72148d6abb3298))
* **tasks:** name the map heading after the map and pair both toggles ([b1efd2e](https://github.com/tarkovtracker-org/TarkovTracker/commit/b1efd2e7d144a123ed2126c0c0aaf815b75f46aa))
* **maps:** sync map help seen flag across mounted map instances ([33cfcf4](https://github.com/tarkovtracker-org/TarkovTracker/commit/33cfcf4e4fe40efade7eaa5d5844c7d5514b1688))
* **tasks:** use a native dialog element for the fullscreen map overlay ([f0608de](https://github.com/tarkovtracker-org/TarkovTracker/commit/f0608de7f1643170c091e567bb4c9422412144e4))
* **tasks:** validate initialView center coordinates and trap focus in map fullscreen ([ca33825](https://github.com/tarkovtracker-org/TarkovTracker/commit/ca3382574cd02092f6629a29e1421c7f3452ef8e))


### Features

* **tasks:** expand task map panel by default with obvious toggle and fullscreen view ([e3d7d65](https://github.com/tarkovtracker-org/TarkovTracker/commit/e3d7d652ad9751f1c91cc1460ca25acd98725833))
* **maps:** redesign map controls and fit the fullscreen map to the viewport ([979e70c](https://github.com/tarkovtracker-org/TarkovTracker/commit/979e70c84e448412d1bd700892aa8afe9770e4b7))

## [1.71.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.71.1...v1.71.2) (2026-08-15)


### Bug Fixes

* **api:** authenticate before decoding URL params in gateway write routes ([c5b7365](https://github.com/tarkovtracker-org/TarkovTracker/commit/c5b736520d841f8514a46c413639990a6e457838))
* **api:** stop leaking internal error messages in gateway 500 responses ([fca6504](https://github.com/tarkovtracker-org/TarkovTracker/commit/fca6504ad19e0fd03905dcc42366cca72d6ba215))

## [1.71.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.71.0...v1.71.1) (2026-08-15)


### Bug Fixes

* **app:** recover when the entry module fails to load after a deploy ([#737](https://github.com/tarkovtracker-org/TarkovTracker/issues/737)) ([dd659b7](https://github.com/tarkovtracker-org/TarkovTracker/commit/dd659b76ed957140cbdf2dd3061a966923c83255)), closes [#697](https://github.com/tarkovtracker-org/TarkovTracker/issues/697)

# [1.71.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.70.2...v1.71.0) (2026-08-15)


### Features

* **admin:** manage promoted Twitch stream ([#731](https://github.com/tarkovtracker-org/TarkovTracker/issues/731)) ([4ab7312](https://github.com/tarkovtracker-org/TarkovTracker/commit/4ab73121c5d3e62b8f37ce834ca0844dafc3d64e))

## [1.70.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.70.1...v1.70.2) (2026-08-14)


### Bug Fixes

* **api:** improve locale overlay coverage and cache freshness ([#725](https://github.com/tarkovtracker-org/TarkovTracker/issues/725)) ([d1de3fe](https://github.com/tarkovtracker-org/TarkovTracker/commit/d1de3fec225f0c424fa24d7f7a68ff1b64eeec14))

## [1.70.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.70.0...v1.70.1) (2026-08-14)


### Bug Fixes

* **i18n:** apply per-locale overlay corrections to tarkov.dev data ([27cd16d](https://github.com/tarkovtracker-org/TarkovTracker/commit/27cd16d86db0111d2c512894936159d68f2f9604))

# [1.70.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.69.4...v1.70.0) (2026-08-14)


### Bug Fixes

* **i18n:** add pl and pt to llms.txt UI locales line ([973b5f2](https://github.com/tarkovtracker-org/TarkovTracker/commit/973b5f21b58f83194a7530a3ff0391f0e48295ab))
* **settings:** apply review feedback to settings cards and locale copy ([49bfe5b](https://github.com/tarkovtracker-org/TarkovTracker/commit/49bfe5baed299b68806482d04357ed8627fdf7ab))
* **settings:** canonicalize hidden prestige deep links and simplify routing ([cd685a2](https://github.com/tarkovtracker-org/TarkovTracker/commit/cd685a2e225f76c515c4e06f8f988f106f001c06))
* **i18n:** enable Polish and Portuguese locales in supported list ([1049bdc](https://github.com/tarkovtracker-org/TarkovTracker/commit/1049bdce09f594796f4fa92b0ccc322ede38aa46))
* **settings:** extract keybind listening indicator to reduce template complexity ([f8d66ba](https://github.com/tarkovtracker-org/TarkovTracker/commit/f8d66ba88b19db8ccde412080afbce73dd8b3df1))
* **settings:** keep required skills visible when collapsed ([edbb774](https://github.com/tarkovtracker-org/TarkovTracker/commit/edbb774984e23db94983ee4ed749ce340e9460cb))
* **ui:** label general preference switches ([94be44c](https://github.com/tarkovtracker-org/TarkovTracker/commit/94be44c5725f061ecdb2eeee3c806e87dccb14a5))
* **ui:** preserve redirect path on login-required cards ([cf76e00](https://github.com/tarkovtracker-org/TarkovTracker/commit/cf76e00ec45e550b02e950b2fb10d7b064a4bdf1))
* **settings:** preserve tab hash when redirecting hidden prestige route ([95acb33](https://github.com/tarkovtracker-org/TarkovTracker/commit/95acb33067bbb23ccc7253246a8e32cd11c04b72))
* **ui:** refine settings navigation and locale support ([c1ef41b](https://github.com/tarkovtracker-org/TarkovTracker/commit/c1ef41b8343a829767acf6e499dae56f478fb0fa))
* **ui:** remove inert tabindex from SkillsCard tooltip triggers ([1da1621](https://github.com/tarkovtracker-org/TarkovTracker/commit/1da16214b90658a218b264253e7c466cd118fc07))
* **ui:** rewrite slider-thumb as scoped CSS utilities ([e3cb5cd](https://github.com/tarkovtracker-org/TarkovTracker/commit/e3cb5cddae0edda6c780585013ac341a8460ec6d))
* **settings:** stop click propagation on skill tooltip triggers ([a6eed57](https://github.com/tarkovtracker-org/TarkovTracker/commit/a6eed57b73d9fb854133bc45ee219b13e1ceb1fc))
* **settings:** use focusable non-actionable tooltip trigger in skills card ([fe01439](https://github.com/tarkovtracker-org/TarkovTracker/commit/fe0143954eb24c2cf2609140fc9360d35189aa5d))
* **settings:** use native progress/output elements and sync locale docs ([0807914](https://github.com/tarkovtracker-org/TarkovTracker/commit/0807914fd712544b75ffa8ee60f14a51ebaf6a86))


### Features

* **ui:** centralize login-required states into LoginRequiredAlert ([4ef35be](https://github.com/tarkovtracker-org/TarkovTracker/commit/4ef35bef1264a2741587fb58acd58523402ca81a))
* **ui:** improve settings page layout hierarchy and interaction feedback ([3af94d2](https://github.com/tarkovtracker-org/TarkovTracker/commit/3af94d2ca1181b8ea4108ef723bb22c85d98bc5b))

## [1.69.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.69.3...v1.69.4) (2026-08-14)


### Bug Fixes

* **api:** harden gateway input validation and CORS caching ([b3f697e](https://github.com/tarkovtracker-org/TarkovTracker/commit/b3f697ec117212d6b85d56cb4f871bacb9311d2d))

## [1.69.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.69.2...v1.69.3) (2026-08-12)

## [1.69.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.69.1...v1.69.2) (2026-08-12)


### Bug Fixes

* **settings:** support Seasonal Tarkov.dev profile imports ([#712](https://github.com/tarkovtracker-org/TarkovTracker/issues/712)) ([4da4ddf](https://github.com/tarkovtracker-org/TarkovTracker/commit/4da4ddfdd761af5170650893373c5caf4e7a703f))

## [1.69.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.69.0...v1.69.1) (2026-08-11)


### Bug Fixes

* **ui:** centralize scroll root route state ([49564ae](https://github.com/tarkovtracker-org/TarkovTracker/commit/49564ae1a37bfb4f512312fbd03ad977d2bd5453))
* **ui:** respect active back-to-top scroll root ([ff0dd47](https://github.com/tarkovtracker-org/TarkovTracker/commit/ff0dd47b23af615602713ffa2f5a69a915f9edca))
* **ui:** share main scroll container lookup ([56bd353](https://github.com/tarkovtracker-org/TarkovTracker/commit/56bd353c808f656b69147d41ff1b70238034bd18))
* **ui:** track layout content scroll container in BackToTop ([edad24c](https://github.com/tarkovtracker-org/TarkovTracker/commit/edad24c664bb73ab8e3891c420a160239ffb2f3a))

# [1.69.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.68.8...v1.69.0) (2026-08-11)


### Bug Fixes

* **ci:** preserve Lighthouse regression coverage ([8a9d4ee](https://github.com/tarkovtracker-org/TarkovTracker/commit/8a9d4ee6037fa837c1902ea18cbded1ae01c0a66))
* **ci:** stabilize single-run Lighthouse gate ([ad18fd6](https://github.com/tarkovtracker-org/TarkovTracker/commit/ad18fd6f40185975a44831e5b70ca23cde9f837f))
* **ci:** validate Lighthouse config changes ([71f28b6](https://github.com/tarkovtracker-org/TarkovTracker/commit/71f28b667a2e55456de21b193a7f64e0dae4ab8c))


### Features

* **tasks:** add buildWeapon containsAll mods to needed items ([#706](https://github.com/tarkovtracker-org/TarkovTracker/issues/706)) ([a13fa59](https://github.com/tarkovtracker-org/TarkovTracker/commit/a13fa5997f817ae081ce183d2db11ef827d41649)), closes [tarkovtracker-org/TarkovTracker#587](https://github.com/tarkovtracker-org/TarkovTracker/issues/587)


### Performance Improvements

* **ci:** reduce Lighthouse PR audit runs ([d468b5d](https://github.com/tarkovtracker-org/TarkovTracker/commit/d468b5d469ecf674821fc4e9da379fa834e0ee10))

## [1.68.8](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.68.7...v1.68.8) (2026-08-11)


### Bug Fixes

* **ui:** clarify analytics consent status ([4adb7ef](https://github.com/tarkovtracker-org/TarkovTracker/commit/4adb7efb40b4d872380ea124ff53959a6839bf2d))

## [1.68.7](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.68.6...v1.68.7) (2026-08-11)


### Performance Improvements

* **app:** fix CLS, LCP, and INP core web vitals ([#701](https://github.com/tarkovtracker-org/TarkovTracker/issues/701)) ([f29c84a](https://github.com/tarkovtracker-org/TarkovTracker/commit/f29c84a5421fe0fcdd0cc00970d21baafaa0f039))

## [1.68.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.68.5...v1.68.6) (2026-08-11)


### Bug Fixes

* **ui:** align compact credit member cards ([#704](https://github.com/tarkovtracker-org/TarkovTracker/issues/704)) ([8ba8d4e](https://github.com/tarkovtracker-org/TarkovTracker/commit/8ba8d4ef1b9583b05a9a5e974b0c5541db16c460))

## [1.68.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.68.4...v1.68.5) (2026-08-10)


### Performance Improvements

* **app:** remove spa-loading-template and LoadingScreen blocking layers ([#699](https://github.com/tarkovtracker-org/TarkovTracker/issues/699)) ([3142352](https://github.com/tarkovtracker-org/TarkovTracker/commit/31423527cf21e2d6d59f8ee00d15f5e74d06286f))

## [1.68.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.68.3...v1.68.4) (2026-08-10)


### Performance Improvements

* **ui:** bundle all icons locally to eliminate Iconify CDN calls ([#698](https://github.com/tarkovtracker-org/TarkovTracker/issues/698)) ([d492bba](https://github.com/tarkovtracker-org/TarkovTracker/commit/d492bba56e33007884547cde8c74b9077ee67f6e))

## [1.68.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.68.2...v1.68.3) (2026-08-10)


### Bug Fixes

* **hideout:** stop context menu event propagation before async queue ([#696](https://github.com/tarkovtracker-org/TarkovTracker/issues/696)) ([a4654a8](https://github.com/tarkovtracker-org/TarkovTracker/commit/a4654a80c8bb02f507d176a6afe0502d25842cf5))

## [1.68.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.68.1...v1.68.2) (2026-08-10)


### Performance Improvements

* **hideout:** eliminate async component waterfalls and reduce initial render cost ([#695](https://github.com/tarkovtracker-org/TarkovTracker/issues/695)) ([b2299a9](https://github.com/tarkovtracker-org/TarkovTracker/commit/b2299a9913276d0e2beb7455c358632b1d17602d))

## [1.68.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.68.0...v1.68.1) (2026-08-10)


### Bug Fixes

* **ui:** align contributor leaderboard rows ([#694](https://github.com/tarkovtracker-org/TarkovTracker/issues/694)) ([841210c](https://github.com/tarkovtracker-org/TarkovTracker/commit/841210cffb375694bef1fee3b48105dec602b24a))

# [1.68.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.67.0...v1.68.0) (2026-08-10)


### Features

* **ui:** add official .org-vs-.io guide and video walkthroughs to resources ([#683](https://github.com/tarkovtracker-org/TarkovTracker/issues/683)) ([9d77252](https://github.com/tarkovtracker-org/TarkovTracker/commit/9d77252d2903f58de811d0df8e334953849ff750))

# [1.67.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.66.0...v1.67.0) (2026-08-10)


### Features

* **api:** allow renaming API tokens ([#685](https://github.com/tarkovtracker-org/TarkovTracker/issues/685)) ([0cfac2c](https://github.com/tarkovtracker-org/TarkovTracker/commit/0cfac2cecc0b17e6d590fe798c99ba3e20094af6))

# [1.66.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.65.0...v1.66.0) (2026-08-10)


### Features

* **api:** add read-only production database observer ([#667](https://github.com/tarkovtracker-org/TarkovTracker/issues/667)) ([24d3b41](https://github.com/tarkovtracker-org/TarkovTracker/commit/24d3b41942bf00c7cba4efa5549a5c16efee527e))

# [1.65.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.64.2...v1.65.0) (2026-08-10)


### Features

* **ui:** improve credits and footer navigation ([#681](https://github.com/tarkovtracker-org/TarkovTracker/issues/681)) ([5d1940b](https://github.com/tarkovtracker-org/TarkovTracker/commit/5d1940b98b8809dbc9c4aa5c9acb61e2a55c80d2))

## [1.64.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.64.1...v1.64.2) (2026-08-09)

## [1.64.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.64.0...v1.64.1) (2026-08-08)

# [1.64.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.63.3...v1.64.0) (2026-08-08)


### Bug Fixes

* **api:** revoke anon and authenticated EXECUTE on legacy share trigger ([#659](https://github.com/tarkovtracker-org/TarkovTracker/issues/659)) ([4db5e76](https://github.com/tarkovtracker-org/TarkovTracker/commit/4db5e76b1bb75723a4dce64b7cc4d252feeb0235))
* **api:** stop blocking backfill and support missing mode rows ([a02f81c](https://github.com/tarkovtracker-org/TarkovTracker/commit/a02f81c197c55ce66ea1e9667b148b6221383675))


### Features

* **ui:** add GitHub avatar and profile link for Giribaldi_TTV ([ec72b83](https://github.com/tarkovtracker-org/TarkovTracker/commit/ec72b83d2b99d8299a3520564e7619b0151927d0))

## [1.63.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.63.2...v1.63.3) (2026-08-06)


### Bug Fixes

* **api:** backfill normalized progress for accounts that predate the seasonal deploy ([#655](https://github.com/tarkovtracker-org/TarkovTracker/issues/655)) ([23d7cd1](https://github.com/tarkovtracker-org/TarkovTracker/commit/23d7cd12ded42b64fef751a0b27fa227bf832feb)), closes [#650](https://github.com/tarkovtracker-org/TarkovTracker/issues/650)

## [1.63.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.63.1...v1.63.2) (2026-08-06)


### Bug Fixes

* **workers:** use a redirect mode workerd accepts for the active-season lookup ([#653](https://github.com/tarkovtracker-org/TarkovTracker/issues/653)) ([911d27a](https://github.com/tarkovtracker-org/TarkovTracker/commit/911d27acdf78297d05e2eed5cec569468d6a3972))

## [1.63.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.63.0...v1.63.1) (2026-08-06)


### Bug Fixes

* **api:** move the seasonal progress backfill out of the schema migration ([#649](https://github.com/tarkovtracker-org/TarkovTracker/issues/649)) ([02e019a](https://github.com/tarkovtracker-org/TarkovTracker/commit/02e019ae055a9bc397df3efc7292ba1a65045ded)), closes [#641](https://github.com/tarkovtracker-org/TarkovTracker/issues/641)

# [1.63.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.62.3...v1.63.0) (2026-08-06)


### Features

* add Seasonal PvP game mode ([#641](https://github.com/tarkovtracker-org/TarkovTracker/issues/641)) ([5eabd39](https://github.com/tarkovtracker-org/TarkovTracker/commit/5eabd39f518a98bc240659e6c9bc43b06da306ac)), closes [#643](https://github.com/tarkovtracker-org/TarkovTracker/issues/643) [#644](https://github.com/tarkovtracker-org/TarkovTracker/issues/644) [#645](https://github.com/tarkovtracker-org/TarkovTracker/issues/645) [#646](https://github.com/tarkovtracker-org/TarkovTracker/issues/646) [#647](https://github.com/tarkovtracker-org/TarkovTracker/issues/647) [#648](https://github.com/tarkovtracker-org/TarkovTracker/issues/648)

## [1.62.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.62.2...v1.62.3) (2026-08-03)

## [1.62.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.62.1...v1.62.2) (2026-08-03)


### Bug Fixes

* **ui:** gate profile fetch buttons on Turnstile completion ([32ea531](https://github.com/tarkovtracker-org/TarkovTracker/commit/32ea53168c66b19105897b5816956905188218bf))

## [1.62.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.62.0...v1.62.1) (2026-08-03)


### Bug Fixes

* **ui:** make Turnstile widget visible beside the profile fetch ([40a5027](https://github.com/tarkovtracker-org/TarkovTracker/commit/40a5027c2f818859d15968f1b88aa35daa34af9c))

# [1.62.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.61.1...v1.62.0) (2026-08-03)


### Features

* **api:** harden Tarkov.dev profile imports ([#628](https://github.com/tarkovtracker-org/TarkovTracker/issues/628)) ([0e8baaf](https://github.com/tarkovtracker-org/TarkovTracker/commit/0e8baaf1b808dc7ce3983cb2ce4769d024be84bd))

## [1.61.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.61.0...v1.61.1) (2026-08-03)


### Bug Fixes

* **release:** publish patch versions for refactors ([#617](https://github.com/tarkovtracker-org/TarkovTracker/issues/617)) ([f3c393d](https://github.com/tarkovtracker-org/TarkovTracker/commit/f3c393dd6f423b29c65a2e2d4317dd2b0d5d624d))
* **ci:** require manual review for action bumps ([#627](https://github.com/tarkovtracker-org/TarkovTracker/issues/627)) ([423040b](https://github.com/tarkovtracker-org/TarkovTracker/commit/423040beeb8f5652f1e653a373415ea2d9012fcd))

# [1.61.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.60.5...v1.61.0) (2026-07-31)


### Features

* **api:** add ETag/304 conditional reads and gzip to progress endpoints ([9d2ec7e](https://github.com/tarkovtracker-org/TarkovTracker/commit/9d2ec7edb87e9a8f67ce38b73cee64ccc3662232))

## [1.60.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.60.4...v1.60.5) (2026-07-31)


### Bug Fixes

* **api:** bind token prefix to stored game mode, drop tt_ tokens ([#608](https://github.com/tarkovtracker-org/TarkovTracker/issues/608)) ([0f65796](https://github.com/tarkovtracker-org/TarkovTracker/commit/0f6579653337f75eb586bc14a5cc8efbdb9411b0))

## [1.60.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.60.3...v1.60.4) (2026-07-29)


### Performance Improvements

* **api:** select only the active game mode blob on progress reads ([#590](https://github.com/tarkovtracker-org/TarkovTracker/issues/590)) ([6437bd0](https://github.com/tarkovtracker-org/TarkovTracker/commit/6437bd02b5eb407791f8b9717497f181319389b5)), closes [#589](https://github.com/tarkovtracker-org/TarkovTracker/issues/589)

## [1.60.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.60.2...v1.60.3) (2026-07-29)


### Bug Fixes

* **api:** harden abuse-gate error logging ([#596](https://github.com/tarkovtracker-org/TarkovTracker/issues/596)) ([1b46103](https://github.com/tarkovtracker-org/TarkovTracker/commit/1b461036cd8561e4927893f7563c277a62d78f11))

## [1.60.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.60.1...v1.60.2) (2026-07-27)


### Bug Fixes

* **deps:** pin postcss >=8.5.18 to patch directory traversal (SNYK-JS-POSTCSS-18313038) ([#605](https://github.com/tarkovtracker-org/TarkovTracker/issues/605)) ([5a2808b](https://github.com/tarkovtracker-org/TarkovTracker/commit/5a2808bfaedc4d02761fdddf50dedd7e1c49d04d)), closes [#603](https://github.com/tarkovtracker-org/TarkovTracker/issues/603) [#600](https://github.com/tarkovtracker-org/TarkovTracker/issues/600)

## [1.60.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.60.0...v1.60.1) (2026-07-23)


### Bug Fixes

* **api:** finish User-Agent rollout safeguards ([#581](https://github.com/tarkovtracker-org/TarkovTracker/issues/581)) ([123d641](https://github.com/tarkovtracker-org/TarkovTracker/commit/123d6414cde3f9cfdb15cebe08d0fdcabe5e1c71)), closes [#565](https://github.com/tarkovtracker-org/TarkovTracker/issues/565)

# [1.60.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.59.4...v1.60.0) (2026-07-21)


### Features

* **api:** enforce inbound User-Agent and propagate shared UA to upstream fetches ([#572](https://github.com/tarkovtracker-org/TarkovTracker/issues/572)) ([90657a8](https://github.com/tarkovtracker-org/TarkovTracker/commit/90657a814fe78e3747b6bccbc81cfb484823883d))

## [1.59.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.59.3...v1.59.4) (2026-07-21)


### Bug Fixes

* setup script writes .env, reads pnpm version from package.json ([#570](https://github.com/tarkovtracker-org/TarkovTracker/issues/570)) ([4460f03](https://github.com/tarkovtracker-org/TarkovTracker/commit/4460f03f79d8fbd4d7378eed8b13d5f712876050))

## [1.59.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.59.2...v1.59.3) (2026-07-20)


### Bug Fixes

* **api:** address PR 561 review findings ([#562](https://github.com/tarkovtracker-org/TarkovTracker/issues/562)) ([28e9bf2](https://github.com/tarkovtracker-org/TarkovTracker/commit/28e9bf2fa99fe190d78a64af8d60f37d727394b2))

## [1.59.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.59.1...v1.59.2) (2026-07-20)


### Bug Fixes

* **api:** close PR 555 review follow-ups ([#561](https://github.com/tarkovtracker-org/TarkovTracker/issues/561)) ([edb3e36](https://github.com/tarkovtracker-org/TarkovTracker/commit/edb3e368b93b59035b0c687a787dad62591136c8))

## [1.59.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.59.0...v1.59.1) (2026-07-19)


### Bug Fixes

* **ci:** skip automation for locale-only PRs ([#556](https://github.com/tarkovtracker-org/TarkovTracker/issues/556)) ([a5cf0ae](https://github.com/tarkovtracker-org/TarkovTracker/commit/a5cf0ae30ebca972755d993845d56aaeed31284f))

# [1.59.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.58.0...v1.59.0) (2026-07-18)


### Features

* **ui:** rework AppBar right cluster hierarchy and responsive behavior ([#554](https://github.com/tarkovtracker-org/TarkovTracker/issues/554)) ([9deb8db](https://github.com/tarkovtracker-org/TarkovTracker/commit/9deb8db701a3d10655097e64387181d9a80970b3)), closes [settings#keybinds](https://github.com/settings/issues/keybinds) [#keybinds](https://github.com/tarkovtracker-org/TarkovTracker/issues/keybinds)

# [1.58.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.57.1...v1.58.0) (2026-07-18)


### Features

* **ui:** improve dashboard empty states, visual hierarchy, and search shortcut ([#553](https://github.com/tarkovtracker-org/TarkovTracker/issues/553)) ([21dff5c](https://github.com/tarkovtracker-org/TarkovTracker/commit/21dff5cfb0543a905054be0ad7f2f9d731d33018))

## [1.57.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.57.0...v1.57.1) (2026-07-15)


### Bug Fixes

* **app:** reconcile supporter entitlements and Discord links ([#547](https://github.com/tarkovtracker-org/TarkovTracker/issues/547)) ([172bd02](https://github.com/tarkovtracker-org/TarkovTracker/commit/172bd0227b043004d91261d9d76da19f8ceac4df))

# [1.57.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.56.3...v1.57.0) (2026-07-13)


### Bug Fixes

* **app:** add i18n fallbacks for dynamic resource and guide keys ([da91b3e](https://github.com/tarkovtracker-org/TarkovTracker/commit/da91b3eee8cf111212ac924c7a4caeb30fabfc9b))
* **app:** address PR review — i18n fallbacks, nav active state, SEO description ([0ceb9cf](https://github.com/tarkovtracker-org/TarkovTracker/commit/0ceb9cf638d10ba516199c945d326a63da937405))
* **app:** address resources PR review findings ([9631f14](https://github.com/tarkovtracker-org/TarkovTracker/commit/9631f14755b3ae75cf37b8abd28e0bd61c2f22c9))
* **app:** address resources review findings ([776b4a6](https://github.com/tarkovtracker-org/TarkovTracker/commit/776b4a630a2344eb844116599686599590bfca4c))
* **app:** move resources hub to index.vue to fix nested route conflict ([6f91f41](https://github.com/tarkovtracker-org/TarkovTracker/commit/6f91f41ccab36018e1fb8bb3b702a9c19264d162))
* **app:** resolve resources review threads ([92def4e](https://github.com/tarkovtracker-org/TarkovTracker/commit/92def4e40916fdc2bf0d7f67b56463aa5a53443c))


### Features

* **app:** add Resources Hub with guides for external community tools ([f40574b](https://github.com/tarkovtracker-org/TarkovTracker/commit/f40574b985c37b2b472614a96145c7fcd11f703c))
* **app:** redesign resources directory and setup guides ([481f97b](https://github.com/tarkovtracker-org/TarkovTracker/commit/481f97b6f0d96e4dd8e3089b637d6ec80ff37953))

## [1.56.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.56.2...v1.56.3) (2026-07-12)


### Bug Fixes

* **config:** reduce Cloudflare Pages function usage ([#541](https://github.com/tarkovtracker-org/TarkovTracker/issues/541)) ([50ccdb5](https://github.com/tarkovtracker-org/TarkovTracker/commit/50ccdb53129f892de86c82da90ac80d359b409db))

## [1.56.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.56.1...v1.56.2) (2026-07-12)


### Bug Fixes

* **app:** auto-complete non-route objectives on chapter toggle ([b4b2324](https://github.com/tarkovtracker-org/TarkovTracker/commit/b4b23240a4f2c468435e237fd2827bc3ca6d1a3f))
* **app:** enable storyline chapter completion toggle in profile and default ([661a65f](https://github.com/tarkovtracker-org/TarkovTracker/commit/661a65f0464d7ce586fd74cb75607c7c0e8c8e32))

## [1.56.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.56.0...v1.56.1) (2026-07-12)


### Bug Fixes

* **app:** keep subsequence scores below initialism tier ([daa0a9d](https://github.com/tarkovtracker-org/TarkovTracker/commit/daa0a9dfcff4f828629d04d602c6abb773edcfb4))
* **api:** migrate edge functions from Deno std serve to Deno.serve ([86dac2f](https://github.com/tarkovtracker-org/TarkovTracker/commit/86dac2f279818a0eeaf20150b9cc1cbdc3f37c6a))
* **api:** return 400 for invalid JSON on batch task updates ([d75a186](https://github.com/tarkovtracker-org/TarkovTracker/commit/d75a186fc71d1b4e31221b05ef154d71be9dd22e))

# [1.56.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.55.7...v1.56.0) (2026-07-12)


### Bug Fixes

* **config:** address production-readiness review findings ([3af3b2c](https://github.com/tarkovtracker-org/TarkovTracker/commit/3af3b2ccdc6641cdd25917f9404877fde100563b))
* **config:** avoid CodeQL TOCTOU findings in CF worker postprocess ([921155d](https://github.com/tarkovtracker-org/TarkovTracker/commit/921155d1d2bf397168539758adadd16af3b462b2))
* **config:** declare empty preview APP_URL and analytics vars ([3c66b51](https://github.com/tarkovtracker-org/TarkovTracker/commit/3c66b517fe18e0d3a3c0735202d95482f3322c3a))
* **ci:** harden link check and drop bogus changelog issue refs ([959c35e](https://github.com/tarkovtracker-org/TarkovTracker/commit/959c35e86664ac7c83711827eb48a3fa77be35c7))
* **config:** quiet production build noise from sitemap runtime path ([e3a03a1](https://github.com/tarkovtracker-org/TarkovTracker/commit/e3a03a14df2a24412257b75dcef6c00528276262))
* **config:** strip bare node: side-effect imports from CF worker ([2725338](https://github.com/tarkovtracker-org/TarkovTracker/commit/27253381fa619de04632b6cc035e4dae2bbdf48a)), closes [nitrojs/nitro#4164](https://github.com/nitrojs/nitro/issues/4164)
* **config:** type readdir Dirent as utf8 string names ([480a563](https://github.com/tarkovtracker-org/TarkovTracker/commit/480a563ecee7d6881cada92f8134cfc953603046))


### Features

* **api:** harden rate limiting with per-IP backstop, token cap, and 429 observability ([#523](https://github.com/tarkovtracker-org/TarkovTracker/issues/523)) ([b34c04d](https://github.com/tarkovtracker-org/TarkovTracker/commit/b34c04daa0625f81b0c33a6f187f8d44c458cf7a))

## [1.55.7](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.55.6...v1.55.7) (2026-07-11)


### Bug Fixes

* **workers:** address review — safe load retry and conditional alarm wipe ([619ac81](https://github.com/tarkovtracker-org/TarkovTracker/commit/619ac81b86ea16786b2ae7b333c04561b1bdfe92))
* **workers:** address review — safe test cleanup, storage error logging, throttled path coverage ([6b4f0a6](https://github.com/tarkovtracker-org/TarkovTracker/commit/6b4f0a68969a78a8aa20e06a47f0c00fc1d2d8b5))
* **workers:** clear DO alarm metadata on rate-limit cleanup ([e7f644f](https://github.com/tarkovtracker-org/TarkovTracker/commit/e7f644f666de9ad5c9bdc8d9e0db3c90dcfa2c37))
* **workers:** default DO rate-limit cleanup unless retain is set ([f521024](https://github.com/tarkovtracker-org/TarkovTracker/commit/f52102457e5d759c263ae8971ac6cc5119e48543))
* **workers:** keep sliding rate-limit hits past stored resetAt ([0855aa5](https://github.com/tarkovtracker-org/TarkovTracker/commit/0855aa5fea170bb3f5fd417adfc254904309d15c))
* **workers:** restore bounded retention for ephemeral DO rate-limit keys ([6641b48](https://github.com/tarkovtracker-org/TarkovTracker/commit/6641b484e9c2d98522dcb370f0c9919558c66272))


### Performance Improvements

* **workers:** eliminate DO cleanup alarms via lazy expiration ([ad51e62](https://github.com/tarkovtracker-org/TarkovTracker/commit/ad51e620f9f85cc1348fa892d0961044dd98080e))

## [1.55.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.55.5...v1.55.6) (2026-07-11)


### Bug Fixes

* **app:** throttle client log beacons and cache CORS preflights ([#527](https://github.com/tarkovtracker-org/TarkovTracker/issues/527)) ([2e39283](https://github.com/tarkovtracker-org/TarkovTracker/commit/2e3928316fa6ab3dbdfa120812d385f8cb3b9934))

## [1.55.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.55.4...v1.55.5) (2026-07-11)


### Bug Fixes

* **app:** populate skill image links from tarkov.dev CDN ([#522](https://github.com/tarkovtracker-org/TarkovTracker/issues/522)) ([5ea73ff](https://github.com/tarkovtracker-org/TarkovTracker/commit/5ea73ffc75a59b2f42a0f01d79e18813bc336346))

## [1.55.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.55.3...v1.55.4) (2026-07-10)


### Bug Fixes

* **app:** tighten fuzzy search matching ([#519](https://github.com/tarkovtracker-org/TarkovTracker/issues/519)) ([78759f0](https://github.com/tarkovtracker-org/TarkovTracker/commit/78759f09fdb9e30596266d88911405254483fc40))

## [1.55.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.55.2...v1.55.3) (2026-07-10)


### Bug Fixes

* **tasks:** backfill trader standing when marking available ([#518](https://github.com/tarkovtracker-org/TarkovTracker/issues/518)) ([592771d](https://github.com/tarkovtracker-org/TarkovTracker/commit/592771d24c3827fb08d9e296b39fe0a30f37efdd))

## [1.55.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.55.1...v1.55.2) (2026-07-09)


### Bug Fixes

* **app:** stop syncPvpPrestigeLevel bumping progressEpoch to preserve storyline across devices ([#515](https://github.com/tarkovtracker-org/TarkovTracker/issues/515)) ([abd47ad](https://github.com/tarkovtracker-org/TarkovTracker/commit/abd47ad79b0b91d9f2439becf792b513de18edc9))

## [1.55.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.55.0...v1.55.1) (2026-07-08)


### Bug Fixes

* **api:** atomic progress writes via merge_progress_data rpc ([#501](https://github.com/tarkovtracker-org/TarkovTracker/issues/501)) ([e67ddd3](https://github.com/tarkovtracker-org/TarkovTracker/commit/e67ddd3d0d44c841282473f0ff32629bd7b4f144))

# [1.55.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.54.3...v1.55.0) (2026-07-08)


### Features

* **test:** add zero-dep page-load measurement scripts ([#507](https://github.com/tarkovtracker-org/TarkovTracker/issues/507)) ([f522a39](https://github.com/tarkovtracker-org/TarkovTracker/commit/f522a39e51123738c4b714dbd6568fbba3635f6a))

## [1.54.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.54.2...v1.54.3) (2026-07-08)


### Bug Fixes

* **tasks:** gate task availability on requiredPrestige from tarkov.dev ([#513](https://github.com/tarkovtracker-org/TarkovTracker/issues/513)) ([31d690c](https://github.com/tarkovtracker-org/TarkovTracker/commit/31d690cb02b028bf777532b8cad5fb56157f3f4f)), closes [#508](https://github.com/tarkovtracker-org/TarkovTracker/issues/508)

## [1.54.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.54.1...v1.54.2) (2026-07-08)


### Bug Fixes

* **tasks:** enforce trader level and reputation requirements in task availability ([#514](https://github.com/tarkovtracker-org/TarkovTracker/issues/514)) ([782699a](https://github.com/tarkovtracker-org/TarkovTracker/commit/782699a2bf0bb036874defab0ae51b54af4eb6c3)), closes [#512](https://github.com/tarkovtracker-org/TarkovTracker/issues/512)

## [1.54.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.54.0...v1.54.1) (2026-07-08)


### Bug Fixes

* **maps:** align Labs tile map and add tile-map floor switching ([#467](https://github.com/tarkovtracker-org/TarkovTracker/issues/467)) ([1b538b4](https://github.com/tarkovtracker-org/TarkovTracker/commit/1b538b438c6498e561e4ef4e65fbd1410af862a9)), closes [#276](https://github.com/tarkovtracker-org/TarkovTracker/issues/276)

# [1.54.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.53.0...v1.54.0) (2026-07-08)


### Features

* **tasks:** search task reward items ([#497](https://github.com/tarkovtracker-org/TarkovTracker/issues/497)) ([c09a2ba](https://github.com/tarkovtracker-org/TarkovTracker/commit/c09a2ba8e7c93723cba823c2babbbdc80aa1c6e3))

# [1.53.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.52.1...v1.53.0) (2026-07-08)


### Features

* **api:** add tiered daily rate limits and burst smoothing ([#499](https://github.com/tarkovtracker-org/TarkovTracker/issues/499)) ([4d6f6e2](https://github.com/tarkovtracker-org/TarkovTracker/commit/4d6f6e24cdcfe2b42fad9240e2bb0aa9d1f54b39))

## [1.52.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.52.0...v1.52.1) (2026-07-06)


### Bug Fixes

* **api:** precompute tasks-core to KV to eliminate Error 1102 on cold colos ([#502](https://github.com/tarkovtracker-org/TarkovTracker/issues/502)) ([dedc523](https://github.com/tarkovtracker-org/TarkovTracker/commit/dedc523e467334e07beabe48897a648fe91cad82))

# [1.52.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.51.0...v1.52.0) (2026-07-01)


### Features

* **ui:** remember map panel collapsed state ([cad8df4](https://github.com/tarkovtracker-org/TarkovTracker/commit/cad8df4f5359958379034dcd9e67ce70e4bfd656))

# [1.51.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.50.8...v1.51.0) (2026-07-01)


### Features

* **app:** rework supporter perks, one-time UX, and legal copy ([#494](https://github.com/tarkovtracker-org/TarkovTracker/issues/494)) ([a18a5f9](https://github.com/tarkovtracker-org/TarkovTracker/commit/a18a5f9974860f8b90d2532db5fbd64dcb7c9821))

## [1.50.8](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.50.7...v1.50.8) (2026-06-30)


### Bug Fixes

* **config:** revoke unused client write grants on user_system ([#489](https://github.com/tarkovtracker-org/TarkovTracker/issues/489)) ([3e42ae2](https://github.com/tarkovtracker-org/TarkovTracker/commit/3e42ae2c90f4e48aef60d13779daf85a35cf8298))

## [1.50.7](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.50.6...v1.50.7) (2026-06-30)


### Bug Fixes

* **config:** reconcile production schema drift into migrations ([#488](https://github.com/tarkovtracker-org/TarkovTracker/issues/488)) ([36d2a88](https://github.com/tarkovtracker-org/TarkovTracker/commit/36d2a8818a1e203b7c1b3b5c8f82de3e26be6d8c))

## [1.50.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.50.5...v1.50.6) (2026-06-30)


### Performance Improvements

* **config:** drop unused supporters and game_mode indexes ([#487](https://github.com/tarkovtracker-org/TarkovTracker/issues/487)) ([cef1746](https://github.com/tarkovtracker-org/TarkovTracker/commit/cef1746f3bcfc9f61633f629607cc1d5475d0f2d))

## [1.50.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.50.4...v1.50.5) (2026-06-30)


### Performance Improvements

* **config:** drop unused idx_api_tokens_active index ([#485](https://github.com/tarkovtracker-org/TarkovTracker/issues/485)) ([6309eb6](https://github.com/tarkovtracker-org/TarkovTracker/commit/6309eb6f17dc8e434dc0a911a08bde5305c4a85c))

## [1.50.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.50.3...v1.50.4) (2026-06-30)


### Performance Improvements

* **config:** optimize supporters and stripe_events RLS policies ([#484](https://github.com/tarkovtracker-org/TarkovTracker/issues/484)) ([1450314](https://github.com/tarkovtracker-org/TarkovTracker/commit/1450314c9107606dfddd444464a01809323aaa1e))

## [1.50.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.50.2...v1.50.3) (2026-06-30)


### Bug Fixes

* **config:** add deny-all RLS policy on mutation_rate_limits ([#483](https://github.com/tarkovtracker-org/TarkovTracker/issues/483)) ([8821a21](https://github.com/tarkovtracker-org/TarkovTracker/commit/8821a2171240d7312a0adab0ec050a85fb315c81))

## [1.50.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.50.1...v1.50.2) (2026-06-30)


### Bug Fixes

* **config:** harden SECURITY DEFINER functions and capture handle_new_user baseline ([#482](https://github.com/tarkovtracker-org/TarkovTracker/issues/482)) ([5fe69b2](https://github.com/tarkovtracker-org/TarkovTracker/commit/5fe69b266f97f44407107e14d2f0ee9912061024))

## [1.50.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.50.0...v1.50.1) (2026-06-29)


### Performance Improvements

* **api:** skip kappa overlay polling while hidden ([#481](https://github.com/tarkovtracker-org/TarkovTracker/issues/481)) ([30066f8](https://github.com/tarkovtracker-org/TarkovTracker/commit/30066f82fb35e938e0ed1c4253bbc119088637fa))

# [1.50.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.49.1...v1.50.0) (2026-06-29)


### Features

* add korean to supported locales ([#475](https://github.com/tarkovtracker-org/TarkovTracker/issues/475)) ([ddaa53b](https://github.com/tarkovtracker-org/TarkovTracker/commit/ddaa53bf92815fe7c56ef5323e473a6e1e40c6ef))

## [1.49.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.49.0...v1.49.1) (2026-06-24)


### Bug Fixes

* **api:** prevent tasks-core 524s with bounded retry budget and edge SWR ([#474](https://github.com/tarkovtracker-org/TarkovTracker/issues/474)) ([fe2cd41](https://github.com/tarkovtracker-org/TarkovTracker/commit/fe2cd41a2efcfd6029c6a4d476d99206dd51b3b1))

# [1.49.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.48.5...v1.49.0) (2026-06-22)


### Features

* **settings:** add antifandom.com wiki link option ([130d1a0](https://github.com/tarkovtracker-org/TarkovTracker/commit/130d1a0ea1a154ad21667ab8917493e7750364f8))

## [1.48.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.48.4...v1.48.5) (2026-06-18)


### Bug Fixes

* **api:** atomic durable-object rate limiting with graceful fallback ([#465](https://github.com/tarkovtracker-org/TarkovTracker/issues/465)) ([9443722](https://github.com/tarkovtracker-org/TarkovTracker/commit/94437226f30ba13067d2d6ecb6bcc29e830a595d)), closes [#464](https://github.com/tarkovtracker-org/TarkovTracker/issues/464)

## [1.48.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.48.3...v1.48.4) (2026-06-18)


### Bug Fixes

* **api:** rate-limit client log sink and drop logged client IP ([#463](https://github.com/tarkovtracker-org/TarkovTracker/issues/463)) ([c1e9035](https://github.com/tarkovtracker-org/TarkovTracker/commit/c1e90354a9b31910c3fb7cac82718dacf90bdc77))

## [1.48.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.48.2...v1.48.3) (2026-06-17)


### Bug Fixes

* **deps:** patch dependabot security alerts via overrides ([#461](https://github.com/tarkovtracker-org/TarkovTracker/issues/461)) ([8e89a36](https://github.com/tarkovtracker-org/TarkovTracker/commit/8e89a3630a78eca4c60f37662ad403d510cf6f0e))

## [1.48.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.48.1...v1.48.2) (2026-06-17)


### Bug Fixes

* **maps:** add Icebreaker as unavailable static map data ([#458](https://github.com/tarkovtracker-org/TarkovTracker/issues/458)) ([6f654f1](https://github.com/tarkovtracker-org/TarkovTracker/commit/6f654f10a5b2c0f240409779e1472c90c61833c1))
* **ui:** show scrollbar on overflowing map and trader selectors ([#459](https://github.com/tarkovtracker-org/TarkovTracker/issues/459)) ([7002a5c](https://github.com/tarkovtracker-org/TarkovTracker/commit/7002a5c2710f4b69c4014a6c2fd9c9130b3e0456))

## [1.48.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.48.0...v1.48.1) (2026-06-17)


### Bug Fixes

* **hideout:** match skill requirements by canonical skill id ([#457](https://github.com/tarkovtracker-org/TarkovTracker/issues/457)) ([c9d058b](https://github.com/tarkovtracker-org/TarkovTracker/commit/c9d058b09b7ffc808b83ec498072298985f1df5f)), closes [#420](https://github.com/tarkovtracker-org/TarkovTracker/issues/420)

# [1.48.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.47.0...v1.48.0) (2026-06-17)


### Features

* **ui:** cycle through accepted items for "any of these" objectives ([#439](https://github.com/tarkovtracker-org/TarkovTracker/issues/439)) ([ef119a7](https://github.com/tarkovtracker-org/TarkovTracker/commit/ef119a74f2f2892c1ba7e34aa163a45d11eff76d))

# [1.47.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.46.0...v1.47.0) (2026-06-12)


### Features

* **ui:** omnibar global search, activity log, and configurable keybinds ([#443](https://github.com/tarkovtracker-org/TarkovTracker/issues/443)) ([62b849b](https://github.com/tarkovtracker-org/TarkovTracker/commit/62b849be85c60c3ddbf56202181f5e53f3934910))

# [1.46.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.45.5...v1.46.0) (2026-06-07)


### Features

* **ui:** consolidate dashboard trader sort + cleanup from stale branches ([#430](https://github.com/tarkovtracker-org/TarkovTracker/issues/430)) ([9e93624](https://github.com/tarkovtracker-org/TarkovTracker/commit/9e9362489b06646af14958ec8e4836f6481c1dd0))

## [1.45.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.45.4...v1.45.5) (2026-06-06)


### Bug Fixes

* **api:** reconcile stale clamped lastApiUpdate.at from history ([#429](https://github.com/tarkovtracker-org/TarkovTracker/issues/429)) ([1a74023](https://github.com/tarkovtracker-org/TarkovTracker/commit/1a7402350ef25c07749676e873f863e571c35835))

## [1.45.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.45.3...v1.45.4) (2026-06-06)


### Bug Fixes

* **api:** make 1970 timestamp backfill timeout-safe ([#428](https://github.com/tarkovtracker-org/TarkovTracker/issues/428)) ([1a70bad](https://github.com/tarkovtracker-org/TarkovTracker/commit/1a70badd8dcd8c7a4caada0d95d6e08b546bbed7))

## [1.45.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.45.2...v1.45.3) (2026-06-06)


### Bug Fixes

* **api:** stop clamping API sync timestamps to int32 (1970 in Sync History) ([#426](https://github.com/tarkovtracker-org/TarkovTracker/issues/426)) ([41fe3dd](https://github.com/tarkovtracker-org/TarkovTracker/commit/41fe3dd09371bc81126ca3129c359a629fd3c6a0)), closes [#425](https://github.com/tarkovtracker-org/TarkovTracker/issues/425)

## [1.45.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.45.1...v1.45.2) (2026-05-31)


### Bug Fixes

* switch from fr to dev TrackerBot link ([dbe337d](https://github.com/tarkovtracker-org/TarkovTracker/commit/dbe337dbf1fcb65c0a4acbd8326a2995c7b0fef2))

## [1.45.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.45.0...v1.45.1) (2026-05-30)


### Bug Fixes

* **deps:** patch moderate ip-address/brace-expansion/ws advisories ([#413](https://github.com/tarkovtracker-org/TarkovTracker/issues/413)) ([7358a03](https://github.com/tarkovtracker-org/TarkovTracker/commit/7358a03c201e134af2a5d22caa706fc6c6b6d32c))

# [1.45.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.44.2...v1.45.0) (2026-05-30)


### Features

* **ui:** rewrite /kappa as compact trader-grouped overview ([#411](https://github.com/tarkovtracker-org/TarkovTracker/issues/411)) ([01d4166](https://github.com/tarkovtracker-org/TarkovTracker/commit/01d41667a12167d98c4362d4949a03ffc2a6b150)), closes [#89](https://github.com/tarkovtracker-org/TarkovTracker/issues/89)

## [1.44.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.44.1...v1.44.2) (2026-05-29)


### Bug Fixes

* **app:** tighten metadata skip-list path matching ([#410](https://github.com/tarkovtracker-org/TarkovTracker/issues/410)) ([218a412](https://github.com/tarkovtracker-org/TarkovTracker/commit/218a4122d32ae46c7248ecdf5664345fe4a75196))

## [1.44.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.44.0...v1.44.1) (2026-05-29)


### Performance Improvements

* **app:** fast-path translation engine with JSONPath fallback ([#408](https://github.com/tarkovtracker-org/TarkovTracker/issues/408)) ([88ade9c](https://github.com/tarkovtracker-org/TarkovTracker/commit/88ade9c609d3dad34f0d3185be0348161f8fe961))

# [1.44.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.43.0...v1.44.0) (2026-05-28)


### Features

* **admin:** add supporter override with twitch embed fix ([#407](https://github.com/tarkovtracker-org/TarkovTracker/issues/407)) ([dd9187e](https://github.com/tarkovtracker-org/TarkovTracker/commit/dd9187e15e88ad176196c9ff4a03745d0cedd19e))

# [1.43.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.42.0...v1.43.0) (2026-05-28)


### Features

* **ui:** supporter tier badge + subscriber management flow ([#405](https://github.com/tarkovtracker-org/TarkovTracker/issues/405)) ([4e98259](https://github.com/tarkovtracker-org/TarkovTracker/commit/4e98259175978d17385f94097d154a746acdd895))

# [1.42.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.41.0...v1.42.0) (2026-05-27)


### Features

* automated supporter system with Stripe Checkout + Discord roles ([#346](https://github.com/tarkovtracker-org/TarkovTracker/issues/346)) ([f02c6b4](https://github.com/tarkovtracker-org/TarkovTracker/commit/f02c6b460aaf6c16a46bd4c3fc23f7459ce1eec4))

# [1.41.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.40.0...v1.41.0) (2026-05-24)


### Features

* **ui:** add compact tooltip density toggle for map objectives ([#369](https://github.com/tarkovtracker-org/TarkovTracker/issues/369)) ([eb32530](https://github.com/tarkovtracker-org/TarkovTracker/commit/eb32530b82916a9b825cae02263e41bfad69cf0c)), closes [#122](https://github.com/tarkovtracker-org/TarkovTracker/issues/122)
* add debug state export for bug reports ([#243](https://github.com/tarkovtracker-org/TarkovTracker/issues/243)) ([#371](https://github.com/tarkovtracker-org/TarkovTracker/issues/371)) ([95822be](https://github.com/tarkovtracker-org/TarkovTracker/commit/95822be3b78c83fd50d29f8cca3c443062b92262))
* **ui:** add Kappa and Lightkeeper quest overview tracker (Closes [#89](https://github.com/tarkovtracker-org/TarkovTracker/issues/89)) ([#375](https://github.com/tarkovtracker-org/TarkovTracker/issues/375)) ([b688e15](https://github.com/tarkovtracker-org/TarkovTracker/commit/b688e153eafdac82d0ca582941c99d1684750ca9))
* **ui:** needed items UI facelift — rarity borders, compact badges, improved spacing ([#370](https://github.com/tarkovtracker-org/TarkovTracker/issues/370)) ([0a5dff6](https://github.com/tarkovtracker-org/TarkovTracker/commit/0a5dff66bc56546b6d4eb34bce771fa33eeac8ad)), closes [#107](https://github.com/tarkovtracker-org/TarkovTracker/issues/107) [#372](https://github.com/tarkovtracker-org/TarkovTracker/issues/372)

# [1.40.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.39.0...v1.40.0) (2026-05-21)


### Features

* **ui:** show task alternatives badge for quest choices (Closes [#189](https://github.com/tarkovtracker-org/TarkovTracker/issues/189), Closes [#188](https://github.com/tarkovtracker-org/TarkovTracker/issues/188)) ([#376](https://github.com/tarkovtracker-org/TarkovTracker/issues/376)) ([55b193f](https://github.com/tarkovtracker-org/TarkovTracker/commit/55b193fc1fc85c25fec388778540458450922d3f))

# [1.39.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.38.0...v1.39.0) (2026-05-21)


### Features

* **ui:** replace filter checkboxes with toggles and descriptive labels ([#123](https://github.com/tarkovtracker-org/TarkovTracker/issues/123)) ([#373](https://github.com/tarkovtracker-org/TarkovTracker/issues/373)) ([03effcb](https://github.com/tarkovtracker-org/TarkovTracker/commit/03effcbcf2a4ec4a459a26e5f1b2d57df9461b75))

# [1.38.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.37.4...v1.38.0) (2026-05-21)


### Features

* **ui:** add PvP/PvE accent theming to app shell borders ([#372](https://github.com/tarkovtracker-org/TarkovTracker/issues/372)) ([2a77314](https://github.com/tarkovtracker-org/TarkovTracker/commit/2a773145fc2302684656b9ed96887772b42b10a8)), closes [#104](https://github.com/tarkovtracker-org/TarkovTracker/issues/104)
* **ui:** add section headers to nav drawer for clearer grouping ([#108](https://github.com/tarkovtracker-org/TarkovTracker/issues/108)) ([#374](https://github.com/tarkovtracker-org/TarkovTracker/issues/374)) ([1eb0123](https://github.com/tarkovtracker-org/TarkovTracker/commit/1eb012365add4fc6b314af0e2dfe66a37b6b73c8))

## [1.37.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.37.3...v1.37.4) (2026-05-20)


### Bug Fixes

* **deps:** eliminate deprecated vue-i18n v10 nested dependency ([#383](https://github.com/tarkovtracker-org/TarkovTracker/issues/383)) ([9a3b95d](https://github.com/tarkovtracker-org/TarkovTracker/commit/9a3b95d6976c4db83c7f6ae47289dcad86c52744))
* **ci:** sync workers/api-gateway lockfile with package.json ([#377](https://github.com/tarkovtracker-org/TarkovTracker/issues/377)) ([7af1846](https://github.com/tarkovtracker-org/TarkovTracker/commit/7af184647d82358d9ed4ede4339095d8062db51e))

## [1.37.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.37.2...v1.37.3) (2026-05-15)


### Bug Fixes

* **api:** harden POST /progress/task/{id} validation ([#360](https://github.com/tarkovtracker-org/TarkovTracker/issues/360)) ([a749f30](https://github.com/tarkovtracker-org/TarkovTracker/commit/a749f30c74eec96d17d7be05bf1de8cc78aea83e))

## [1.37.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.37.1...v1.37.2) (2026-05-14)


### Bug Fixes

* **ci:** lower homepage Lighthouse performance threshold to 0.35 ([#382](https://github.com/tarkovtracker-org/TarkovTracker/issues/382)) ([0b67053](https://github.com/tarkovtracker-org/TarkovTracker/commit/0b67053407b42ed29b23c10d17cb44708749ab47))

## [1.37.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.37.0...v1.37.1) (2026-05-09)


### Bug Fixes

* **config:** move Twitch client ID to runtime config ([a061595](https://github.com/tarkovtracker-org/TarkovTracker/commit/a061595bb93b7906537b6ecbfd0ab99b807d0b4e))

# [1.37.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.36.0...v1.37.0) (2026-05-09)


### Features

* **ui:** enable promoted Twitch embed with live-only display ([1215c8b](https://github.com/tarkovtracker-org/TarkovTracker/commit/1215c8b06de6a7c2011aa6ffee39b598e09a3cc1))

# [1.36.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.35.4...v1.36.0) (2026-05-08)


### Features

* **api:** expose rate-limit headers on every response ([a633dc8](https://github.com/tarkovtracker-org/TarkovTracker/commit/a633dc8770b5dd63746d06dccf5c9f600203077e))

## [1.35.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.35.3...v1.35.4) (2026-05-06)


### Bug Fixes

* **maps:** add worker-src CSP directive and pre-bundle leaflet ([d5cf813](https://github.com/tarkovtracker-org/TarkovTracker/commit/d5cf8130c4e096844e749c85dd00bae99cbede96))
* **app:** clarify getStaticMapKey signature to accept separate normalizedName ([ae05ec7](https://github.com/tarkovtracker-org/TarkovTracker/commit/ae05ec7b01633ddb9dbc28203e91acb1f2dca494))
* **app:** extract deriveStaticMapKey helper to unify map key normalization ([0a7392c](https://github.com/tarkovtracker-org/TarkovTracker/commit/0a7392cea20f0d0e2aaaaad7ba4d93792002c49c))
* **app:** use normalizedName for locale-independent map key derivation ([955125b](https://github.com/tarkovtracker-org/TarkovTracker/commit/955125b98cb4f55cf7f91037d65e738c318785b2))
* **app:** use normalizedName to select primary Ground Zero map variant ([d398526](https://github.com/tarkovtracker-org/TarkovTracker/commit/d3985262c84554264f0db81bfe3e15fa17be51dc))

## [1.35.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.35.2...v1.35.3) (2026-05-06)


### Bug Fixes

* **app:** use normalizedName for locale-independent map key derivation ([effdaf6](https://github.com/tarkovtracker-org/TarkovTracker/commit/effdaf68df3aae031d3e87be8216aff35274c92a))

## [1.35.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.35.1...v1.35.2) (2026-05-06)


### Bug Fixes

* **app:** restore metadata hydration in dev ([#352](https://github.com/tarkovtracker-org/TarkovTracker/issues/352)) ([bc5352d](https://github.com/tarkovtracker-org/TarkovTracker/commit/bc5352d59ed43fbe474e9db283cc80330f57350d))

## [1.35.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.35.0...v1.35.1) (2026-05-05)


### Bug Fixes

* **ui:** disable promoted Twitch embed popup ([9f2ea01](https://github.com/tarkovtracker-org/TarkovTracker/commit/9f2ea018aee8dca01b28c6e219b53ba3602590c2))

# [1.35.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.34.5...v1.35.0) (2026-05-04)


### Features

* **ui:** add promoted Twitch embed for Glorious_E ([a1856b7](https://github.com/tarkovtracker-org/TarkovTracker/commit/a1856b7d90b0c6e6d5b312e42503647681883888))

## [1.34.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.34.4...v1.34.5) (2026-05-03)


### Bug Fixes

* **app:** migrate storyline page from useHead to useSeoMeta ([e2da075](https://github.com/tarkovtracker-org/TarkovTracker/commit/e2da0754561b210c3993a41d718fe14339f21fc3))

## [1.34.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.34.3...v1.34.4) (2026-05-03)


### Bug Fixes

* **app:** address architecture review feedback ([20cfc5b](https://github.com/tarkovtracker-org/TarkovTracker/commit/20cfc5b739a1e1e69deed56d163ff1ede89573c1))
* **app:** address architecture review feedback ([82bf641](https://github.com/tarkovtracker-org/TarkovTracker/commit/82bf6419733d98308e1f0368bf97f69c8228acf5))
* **app:** address PR [#343](https://github.com/tarkovtracker-org/TarkovTracker/issues/343) review feedback ([f988b69](https://github.com/tarkovtracker-org/TarkovTracker/commit/f988b694c9e1113da49bb16d0c11badcc8e3c7e1))
* **api:** allow unauthenticated access to cache-meta endpoint ([f5e2a75](https://github.com/tarkovtracker-org/TarkovTracker/commit/f5e2a75e70a5c4c1634a3d79944fc0b7c0ca47af))
* **app:** tighten map objective review fixes ([07ba4ea](https://github.com/tarkovtracker-org/TarkovTracker/commit/07ba4ea0908c2fd830b99a790143a7deadf4c24a))

## [1.34.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.34.2...v1.34.3) (2026-05-03)


### Bug Fixes

* **app:** address PR [#341](https://github.com/tarkovtracker-org/TarkovTracker/issues/341) review feedback ([585ec1c](https://github.com/tarkovtracker-org/TarkovTracker/commit/585ec1c0eb130525599f9b39ad44c38e36d61284))
* **app:** address production review blockers ([3a60844](https://github.com/tarkovtracker-org/TarkovTracker/commit/3a608448d39ad6a45be1c97e8401edc8e9a08782))
* address review feedback hardening ([63d5fb0](https://github.com/tarkovtracker-org/TarkovTracker/commit/63d5fb0a1a29f14a64ed0953845f0a952fbd671d))
* **app:** guard auth migration generations ([de01967](https://github.com/tarkovtracker-org/TarkovTracker/commit/de019677505ae83c75e01385c74bbb2ec72722cc))

## [1.34.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.34.1...v1.34.2) (2026-05-03)


### Bug Fixes

* **api:** reduce task objective payload size ([2d02562](https://github.com/tarkovtracker-org/TarkovTracker/commit/2d02562152476bce80cb50e914915208f40ecffc))

## [1.34.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.34.0...v1.34.1) (2026-05-03)


### Bug Fixes

* **api:** slim task objectives payload ([#339](https://github.com/tarkovtracker-org/TarkovTracker/issues/339)) ([8601e9b](https://github.com/tarkovtracker-org/TarkovTracker/commit/8601e9b08dbde50c0689a89f5854b7b01aa34077))

# [1.34.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.33.4...v1.34.0) (2026-05-03)


### Bug Fixes

* **app:** address follow-up review feedback ([477f78b](https://github.com/tarkovtracker-org/TarkovTracker/commit/477f78bcfbe12e1530934a9c3b19f7ef15ce1a5b))
* **api:** address json migration review feedback ([166d85d](https://github.com/tarkovtracker-org/TarkovTracker/commit/166d85d09319e54d4b6efd1d8042525415b0995e))
* **api:** address json migration review follow-ups ([b118c47](https://github.com/tarkovtracker-org/TarkovTracker/commit/b118c471cf0d47dfe6fb8c01b6522f8b7f56f100))
* **app:** address pr review feedback ([3528e9c](https://github.com/tarkovtracker-org/TarkovTracker/commit/3528e9c22f2cd4180e0d997c072d21ac29e7a459))
* **app:** guard stale metadata responses ([92c9d4b](https://github.com/tarkovtracker-org/TarkovTracker/commit/92c9d4b2cc000165585ba7efb99ded51514c81d8))
* **app:** refine metadata request cleanup ([ece772a](https://github.com/tarkovtracker-org/TarkovTracker/commit/ece772a638ddfdbfb4c828563063b73b6452a75b))


### Features

* **api:** migrate tarkov static data to json ([a27cce4](https://github.com/tarkovtracker-org/TarkovTracker/commit/a27cce4e3cdfe72cf93be224b75af8f5776e37ab))

## [1.33.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.33.3...v1.33.4) (2026-05-02)


### Bug Fixes

* **app:** address analysis findings ([fa928bb](https://github.com/tarkovtracker-org/TarkovTracker/commit/fa928bbae4b872cc7abe5251dc09ac01a5119a06))

## [1.33.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.33.2...v1.33.3) (2026-05-01)


### Bug Fixes

* **config:** add never-stale escape for stale auto-close ([574675c](https://github.com/tarkovtracker-org/TarkovTracker/commit/574675c865dcc38d78a05419d28f0018bc764ffb))

## [1.33.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.33.1...v1.33.2) (2026-04-29)


### Bug Fixes

* **ci:** allow Nuxt dependabot auto-merge ([3f2b21e](https://github.com/tarkovtracker-org/TarkovTracker/commit/3f2b21eb7356ccc9af3a95d213ebb5a39d84d3ec))

## [1.33.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.33.0...v1.33.1) (2026-04-28)


### Bug Fixes

* **ui:** remove stale SelectMenu width overrides ([964d825](https://github.com/tarkovtracker-org/TarkovTracker/commit/964d825b0362f298a2cba08ab298485d1bd5dc5d))

# [1.33.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.32.0...v1.33.0) (2026-04-28)


### Features

* **settings:** import Tarkov.dev profile URLs ([ba6985f](https://github.com/tarkovtracker-org/TarkovTracker/commit/ba6985ffc44ac038b31369380c5eeea790050615)), closes [#315](https://github.com/tarkovtracker-org/TarkovTracker/issues/315)

# [1.32.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.31.3...v1.32.0) (2026-04-27)


### Features

* **settings:** move API tokens into settings tab ([#314](https://github.com/tarkovtracker-org/TarkovTracker/issues/314)) ([04d26a4](https://github.com/tarkovtracker-org/TarkovTracker/commit/04d26a4f9db36b03ed7dea8f6fe0b89b638500f6))

## [1.31.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.31.2...v1.31.3) (2026-04-27)


### Bug Fixes

* **config:** disable nuxt telemetry ([2481f38](https://github.com/tarkovtracker-org/TarkovTracker/commit/2481f387d7ae1efbfe0c4fa88ba2aa4385a3cf9d))

## [1.31.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.31.1...v1.31.2) (2026-04-24)


### Bug Fixes

* **config:** restrict analytics to canonical production hosts ([2b0554e](https://github.com/tarkovtracker-org/TarkovTracker/commit/2b0554eb9318d17a45b2e3191661ce87f9766848))

## [1.31.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.31.0...v1.31.1) (2026-04-22)


### Bug Fixes

* clean persisted tarkov.dev state and ci blockers ([43f8629](https://github.com/tarkovtracker-org/TarkovTracker/commit/43f8629354cda7a84873d9d64885594974b2ff21))
* finalize tarkov profile cleanup rollout ([b0f5351](https://github.com/tarkovtracker-org/TarkovTracker/commit/b0f5351d2138acf6cc34fa54cc4c0851bb575053))
* harden tarkov profile cleanup rollout ([2f01885](https://github.com/tarkovtracker-org/TarkovTracker/commit/2f018859c76edc28029501024ebd01d306a276e5))
* **app:** remove persisted tarkov import mode ([3bd1246](https://github.com/tarkovtracker-org/TarkovTracker/commit/3bd12466be7a9142778b8ccbbbce5314446e50f6))

# [1.31.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.30.0...v1.31.0) (2026-04-09)


### Features

* add prestige management and history controls ([beececd](https://github.com/tarkovtracker-org/TarkovTracker/commit/beececd70762b745a93548935211189d8b1de6f3))

# [1.30.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.29.0...v1.30.0) (2026-04-06)


### Bug Fixes

* **ui:** address help guide accessibility and locale fallbacks ([f451baf](https://github.com/tarkovtracker-org/TarkovTracker/commit/f451baff3f5db21c3c6748abb67de4811fb6d4c7))
* **ui:** finalize drawer focus restoration ([2870479](https://github.com/tarkovtracker-org/TarkovTracker/commit/2870479e56faf36bf9464961ef4bf898e6432b27))
* **ui:** finish page-help production hardening ([158b050](https://github.com/tarkovtracker-org/TarkovTracker/commit/158b0504cf6eddd71718fe5e09adc5115a90dabd))
* **ui:** harden help overlay behavior ([2651c68](https://github.com/tarkovtracker-org/TarkovTracker/commit/2651c68efe090ef0b62daf7741fc784ff077590d))
* **workers:** sync api-gateway lockfile with deps ([20eab30](https://github.com/tarkovtracker-org/TarkovTracker/commit/20eab30752249a1ea2586a7956aa7624ceb85da3))


### Features

* **help:** add page guidance and onboarding flows ([ceb7373](https://github.com/tarkovtracker-org/TarkovTracker/commit/ceb737353394de054d9ddf9d0b65cdc889a3b761))

# [1.29.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.28.8...v1.29.0) (2026-04-06)


### Features

* change TarkovMonitor link to the new page ([fb11d48](https://github.com/tarkovtracker-org/TarkovTracker/commit/fb11d489bf6e807d6a178aba248efe45930ad402))

## [1.28.8](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.28.7...v1.28.8) (2026-04-05)


### Bug Fixes

* **api:** harden edge function auth ([09a4b0a](https://github.com/tarkovtracker-org/TarkovTracker/commit/09a4b0a1fa66567be452ecdf17dedeb357c414d8))

## [1.28.7](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.28.6...v1.28.7) (2026-04-05)


### Bug Fixes

* improve auth diagnostics and refresh project docs ([2f909b3](https://github.com/tarkovtracker-org/TarkovTracker/commit/2f909b330a3689a10a35a4651a7e17a47c3a3eca))

## [1.28.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.28.5...v1.28.6) (2026-04-03)


### Bug Fixes

* update bug-report page link to temp issue ([f59d422](https://github.com/tarkovtracker-org/TarkovTracker/commit/f59d42265efc5cdf47410eca9ca42a4758860ec3))

## [1.28.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.28.4...v1.28.5) (2026-03-29)


### Bug Fixes

* **app:** preserve newer local preferences during sync ([#240](https://github.com/tarkovtracker-org/TarkovTracker/issues/240)) ([5ce73bf](https://github.com/tarkovtracker-org/TarkovTracker/commit/5ce73bf5a3be21a8642932235c5a49b538fd7474))

## [1.28.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.28.3...v1.28.4) (2026-03-28)


### Bug Fixes

* align map metadata and attribution copy ([a53083e](https://github.com/tarkovtracker-org/TarkovTracker/commit/a53083e49be0d2610919282b53bbedc7217ba5c5))

## [1.28.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.28.2...v1.28.3) (2026-03-28)


### Bug Fixes

* **deps:** resolve vue-router volar typecheck warning ([#262](https://github.com/tarkovtracker-org/TarkovTracker/issues/262)) ([50b1355](https://github.com/tarkovtracker-org/TarkovTracker/commit/50b1355a950e4355f37fb624dfe275f07e835e99))

## [1.28.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.28.1...v1.28.2) (2026-03-28)


### Bug Fixes

* **app:** preserve storyline progress sync ([3c40103](https://github.com/tarkovtracker-org/TarkovTracker/commit/3c4010359446ab91b21fd0067dc173d809e3ac86))

## [1.28.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.28.0...v1.28.1) (2026-03-25)


### Bug Fixes

* **previews:** support Pages previews and improve error reports ([#242](https://github.com/tarkovtracker-org/TarkovTracker/issues/242)) ([aa25df7](https://github.com/tarkovtracker-org/TarkovTracker/commit/aa25df7e50d7e54a4aad0845c49948142cf272b8))

# [1.28.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.27.2...v1.28.0) (2026-03-16)


### Bug Fixes

* address PR [#235](https://github.com/tarkovtracker-org/TarkovTracker/issues/235) review feedback ([4828911](https://github.com/tarkovtracker-org/TarkovTracker/commit/482891181ee2f98d443a2f9d87b2335bf49018f2))
* complete preferences legacy migration ([96b79f1](https://github.com/tarkovtracker-org/TarkovTracker/commit/96b79f1cad8d79aba2e080cdc1039e1ddfa588e9))


### Features

* add hide collected filter to needed items (Issue 88) ([85d5f2c](https://github.com/tarkovtracker-org/TarkovTracker/commit/85d5f2c7c758a2eed8ca99457a5e2ad49f42ea8d))

## [1.27.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.27.1...v1.27.2) (2026-03-15)


### Bug Fixes

* reduce remaining layout shifts ([da8f28b](https://github.com/tarkovtracker-org/TarkovTracker/commit/da8f28b89b0648e32e4b52fc69ad7b048554b21f))

## [1.27.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.27.0...v1.27.1) (2026-03-15)


### Bug Fixes

* reduce tasks page layout shifts ([7af3cfa](https://github.com/tarkovtracker-org/TarkovTracker/commit/7af3cfa6dce03445de72dbd38c005aa69a7e26ed))

# [1.27.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.26.1...v1.27.0) (2026-03-15)


### Features

* add analytics tracking and automatic level sync ([7d83971](https://github.com/tarkovtracker-org/TarkovTracker/commit/7d839710e44b54974c0fb8158e230b3cba08e514))

## [1.26.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.26.0...v1.26.1) (2026-03-15)


### Bug Fixes

* refine data backup handling and settings ui ([2a669f1](https://github.com/tarkovtracker-org/TarkovTracker/commit/2a669f1018fe7a019c6bb1726eba8bc98fb3262d))

# [1.26.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.25.6...v1.26.0) (2026-03-14)


### Features

* add sanitized debug export ([cd768df](https://github.com/tarkovtracker-org/TarkovTracker/commit/cd768df5b3fe206d66355b29d9bf9022ee37d525))

## [1.25.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.25.5...v1.25.6) (2026-03-14)


### Bug Fixes

* clone reactive backup state safely ([112c2eb](https://github.com/tarkovtracker-org/TarkovTracker/commit/112c2ebd3ca9f11df5fc70f5350d54737534e96e))

## [1.25.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.25.4...v1.25.5) (2026-03-14)


### Bug Fixes

* clone reactive preferences state safely ([27e47b4](https://github.com/tarkovtracker-org/TarkovTracker/commit/27e47b4c39273004c8ef838c37bd240bace2a43e))

## [1.25.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.25.3...v1.25.4) (2026-03-14)


### Bug Fixes

* force all filter in task graph view ([f106b0f](https://github.com/tarkovtracker-org/TarkovTracker/commit/f106b0fa0f4070976ecabc45dc64439e45f345c8))

## [1.25.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.25.2...v1.25.3) (2026-03-14)


### Bug Fixes

* **csp:** allow cloudflare analytics ([55838b9](https://github.com/tarkovtracker-org/TarkovTracker/commit/55838b983e34e590ca1d90ae09d026fc620e487c))

## [1.25.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.25.1...v1.25.2) (2026-03-14)


### Bug Fixes

* **metadata:** defer startup hydration until app mount ([23886eb](https://github.com/tarkovtracker-org/TarkovTracker/commit/23886ebfc300c7bc72cde5e6091541b816da07c3))

## [1.25.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.25.0...v1.25.1) (2026-03-14)


### Bug Fixes

* repair ga4 dataLayer dispatch ([5f52d4a](https://github.com/tarkovtracker-org/TarkovTracker/commit/5f52d4aa48da74f2ce90f655724af49a0ec04ec4))

# [1.25.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.24.0...v1.25.0) (2026-03-14)


### Features

* add trader progress gradients ([158dc4b](https://github.com/tarkovtracker-org/TarkovTracker/commit/158dc4bc3aa17bc6dad2b404f4c3c423dba8fb44))

# [1.24.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.23.4...v1.24.0) (2026-03-13)


### Bug Fixes

* polish dashboard cards and control alignment ([d2fb050](https://github.com/tarkovtracker-org/TarkovTracker/commit/d2fb0501ad1530ad55908c95bb0e921326d4e572))
* **sync:** preserve item-only progress on refresh ([#234](https://github.com/tarkovtracker-org/TarkovTracker/issues/234)) ([69047b6](https://github.com/tarkovtracker-org/TarkovTracker/commit/69047b6e7fcc010d1436e174dd8ce92f855f8430)), closes [#233](https://github.com/tarkovtracker-org/TarkovTracker/issues/233)


### Features

* refine dashboard trader progress cards ([fe87e02](https://github.com/tarkovtracker-org/TarkovTracker/commit/fe87e02778be5eab77fa497b6eb46a21808abdc2))

## [1.23.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.23.3...v1.23.4) (2026-03-13)


### Bug Fixes

* align compact controls vertically ([da4afff](https://github.com/tarkovtracker-org/TarkovTracker/commit/da4afff12fab357f4b03675c1119c75834e40f57))

## [1.23.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.23.2...v1.23.3) (2026-03-13)


### Bug Fixes

* needed items filter tabs ([ab13d44](https://github.com/tarkovtracker-org/TarkovTracker/commit/ab13d44dda0138baa2dd13ac298ab31bfc78ca9a))

## [1.23.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.23.1...v1.23.2) (2026-03-13)


### Bug Fixes

* improve Supabase runtime config handling ([b82066a](https://github.com/tarkovtracker-org/TarkovTracker/commit/b82066a52959d29e3803f415f8dc003840057bb8))

## [1.23.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.23.0...v1.23.1) (2026-03-13)


### Bug Fixes

* stabilize dashboard recommendation focus flows ([5c6d487](https://github.com/tarkovtracker-org/TarkovTracker/commit/5c6d487779a15a26a688063345013cf53c85193b))

# [1.23.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.22.1...v1.23.0) (2026-03-12)


### Features

* add dashboard recommendations and task focus improvements ([d97299a](https://github.com/tarkovtracker-org/TarkovTracker/commit/d97299afca9016fd121b9e60744885eb2015dd5d))

## [1.22.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.22.0...v1.22.1) (2026-03-12)


### Bug Fixes

* **ci:** pass analytics env vars to deploys ([518d73f](https://github.com/tarkovtracker-org/TarkovTracker/commit/518d73f008285687ce4e1579a8a19e8c6bc40cf9))

# [1.22.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.21.0...v1.22.0) (2026-03-12)


### Bug Fixes

* **test:** correct locale hydration expectation ([758a739](https://github.com/tarkovtracker-org/TarkovTracker/commit/758a73991aa75ad71fe17ac11dff96c44049e95e))


### Features

* **security:** add consent-based analytics and harden runtime protections ([ecff58d](https://github.com/tarkovtracker-org/TarkovTracker/commit/ecff58da8dc948352045c5af84543c490e446032))

# [1.21.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.20.0...v1.21.0) (2026-03-07)


### Features

* **profile:** update storyline and sync flows ([a8b5ee7](https://github.com/tarkovtracker-org/TarkovTracker/commit/a8b5ee73c45e6e4dadd6dca0149430f1a2455dad))

# [1.20.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.19.2...v1.20.0) (2026-03-07)


### Features

* add prestige and sync history support ([b59fbf7](https://github.com/tarkovtracker-org/TarkovTracker/commit/b59fbf7b3a48e664c7111f60ee6af0773eb9eea1))

## [1.19.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.19.1...v1.19.2) (2026-03-06)


### Bug Fixes

* exclude invalid tasks from needed items ([4280a94](https://github.com/tarkovtracker-org/TarkovTracker/commit/4280a9433549a20150c8000289a0b0e65d90ae98))

## [1.19.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.19.0...v1.19.1) (2026-03-05)


### Bug Fixes

* recover from blocked chunk and network asset requests ([45f9599](https://github.com/tarkovtracker-org/TarkovTracker/commit/45f95997d651b22247ee53067a79c9f7d75ca38d))
* **ci:** resolve strict type errors in storyline tests ([cf0e366](https://github.com/tarkovtracker-org/TarkovTracker/commit/cf0e366836d340a226153198622c266a0fa925c9))

# [1.19.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.18.0...v1.19.0) (2026-03-02)


### Features

* **storyline:** clarify route outcomes and progressive unlocks ([d3469fa](https://github.com/tarkovtracker-org/TarkovTracker/commit/d3469fa767f350a3095ce431cdb53114f2a0a36e))

# [1.18.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.17.0...v1.18.0) (2026-03-02)


### Features

* **ui:** redesign storyline route choices for clearer paths ([5da2c0b](https://github.com/tarkovtracker-org/TarkovTracker/commit/5da2c0b4c70cf4059bc083e9095b48bb3dc5b462))

# [1.17.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.16.3...v1.17.0) (2026-03-02)


### Features

* **storyline:** clarify branching routes and blocked objectives ([15e4f55](https://github.com/tarkovtracker-org/TarkovTracker/commit/15e4f55ffba73906e094ce154623e0a70b155221))

## [1.16.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.16.2...v1.16.3) (2026-03-01)


### Bug Fixes

* bust stale tasks-objectives caches ([2247d07](https://github.com/tarkovtracker-org/TarkovTracker/commit/2247d07c7a58058b9bf5eadd943b9f97a5e7a94a))

## [1.16.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.16.1...v1.16.2) (2026-03-01)


### Bug Fixes

* stabilize imports and overlay objective handling ([684c5a8](https://github.com/tarkovtracker-org/TarkovTracker/commit/684c5a8bf5875ec5ab0a288bada7d29a44f81724))

## [1.16.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.16.0...v1.16.1) (2026-02-25)


### Bug Fixes

* allow partial tarkov graphql data to avoid metadata 502s ([7537b33](https://github.com/tarkovtracker-org/TarkovTracker/commit/7537b339a632dc37da1f4fedf7a37c9b84dd44d7))

# [1.16.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.15.1...v1.16.0) (2026-02-24)


### Features

* add llms.txt for agent-friendly site discovery ([43403c7](https://github.com/tarkovtracker-org/TarkovTracker/commit/43403c75b796b9b81d0cdc32848a0cf3879cc96c))

## [1.15.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.15.0...v1.15.1) (2026-02-24)


### Bug Fixes

* add required github headers for contributors api ([f2a35cd](https://github.com/tarkovtracker-org/TarkovTracker/commit/f2a35cd11a0e32b64f75caefb4489fcafbd95dca))
* update credits retry click handler and contributor fetch flow ([a3bbfbb](https://github.com/tarkovtracker-org/TarkovTracker/commit/a3bbfbb1dc6f712f9922fffc33198b05c853dc58))

# [1.15.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.14.1...v1.15.0) (2026-02-24)


### Features

* **app:** add birthday dashboard banner and contributor credits ([f16454c](https://github.com/tarkovtracker-org/TarkovTracker/commit/f16454c23ba31580d8c2ac4c3936420c0c8b7d82))

## [1.14.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.14.0...v1.14.1) (2026-02-24)


### Bug Fixes

* **contributors:** cache GitHub contributors server-side ([8226f62](https://github.com/tarkovtracker-org/TarkovTracker/commit/8226f62fcb3801a3a6fb942f7a4dd776493dfb3d))

# [1.14.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.13.7...v1.14.0) (2026-02-24)


### Features

* resolve TT-203 through TT-217 issue batch ([cf5c2c1](https://github.com/tarkovtracker-org/TarkovTracker/commit/cf5c2c1d1b3fe164c049bd162eb74349781ddcdd))

## [1.13.7](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.13.6...v1.13.7) (2026-02-23)


### Bug Fixes

* **auth:** stabilize OAuth loading lifecycle ([a21914b](https://github.com/tarkovtracker-org/TarkovTracker/commit/a21914b620b9543bfd64325cca04ef202de6354c))

## [1.13.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.13.5...v1.13.6) (2026-02-23)


### Bug Fixes

* always restore original mode after tarkov.dev import failure ([#218](https://github.com/tarkovtracker-org/TarkovTracker/issues/218)) ([597b5d4](https://github.com/tarkovtracker-org/TarkovTracker/commit/597b5d4db6344032e7a9a4a808e137b977e1de78))

## [1.13.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.13.4...v1.13.5) (2026-02-23)


### Bug Fixes

* **hideout:** stabilize route sync watcher and es copy ([16775ce](https://github.com/tarkovtracker-org/TarkovTracker/commit/16775ce4af27e478a1ee6b98f36b07551808c414))

## [1.13.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.13.3...v1.13.4) (2026-02-23)


### Bug Fixes

* **app:** clarify sync/local toast causes and add integration coverage ([#199](https://github.com/tarkovtracker-org/TarkovTracker/issues/199)) ([8bba503](https://github.com/tarkovtracker-org/TarkovTracker/commit/8bba503042a37869334c00c1bc1fda1436e6d87d))

## [1.13.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.13.2...v1.13.3) (2026-02-23)


### Bug Fixes

* **tasks:** avoid collector grouping spam while preserving quest-item splits ([#198](https://github.com/tarkovtracker-org/TarkovTracker/issues/198)) ([4968d5e](https://github.com/tarkovtracker-org/TarkovTracker/commit/4968d5ee3b1b6c19bad848f0041e72df17d95890))

## [1.13.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.13.1...v1.13.2) (2026-02-22)


### Bug Fixes

* **tasks:** block complete action on failed tasks and derive branch failures ([a6f9e23](https://github.com/tarkovtracker-org/TarkovTracker/commit/a6f9e23307a4d03b74c30620091349678e97abd9))

## [1.13.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.13.0...v1.13.1) (2026-02-22)


### Bug Fixes

* **tasks:** apply search filter to map markers ([2dd31c1](https://github.com/tarkovtracker-org/TarkovTracker/commit/2dd31c116b18f7b9c9e0a5f683113d812907ec80))

# [1.13.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.12.7...v1.13.0) (2026-02-22)


### Features

* **settings:** clarify EFT log import when logs are cleared ([1d935e8](https://github.com/tarkovtracker-org/TarkovTracker/commit/1d935e81ccceea417e55b19f14baff14d2622258))

## [1.12.7](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.12.6...v1.12.7) (2026-02-22)


### Bug Fixes

* **version:** use release app version and remove tarkov version config ([a71b361](https://github.com/tarkovtracker-org/TarkovTracker/commit/a71b3618f9ef92eedbc7d8737ea78be1cc25c813))

## [1.12.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.12.5...v1.12.6) (2026-02-22)


### Bug Fixes

* **tasks:** handle merged map ids in objective visibility ([#197](https://github.com/tarkovtracker-org/TarkovTracker/issues/197)) ([877cfd3](https://github.com/tarkovtracker-org/TarkovTracker/commit/877cfd3c3f7366dd6695e5fc7e9458b552731d8f))

## [1.12.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.12.4...v1.12.5) (2026-02-22)


### Bug Fixes

* **a11y:** complete keyboard focus coverage for issue [#103](https://github.com/tarkovtracker-org/TarkovTracker/issues/103) ([e6fcbd7](https://github.com/tarkovtracker-org/TarkovTracker/commit/e6fcbd714a101d86ea64b4f48b761c9632f4e7d6))

## [1.12.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.12.3...v1.12.4) (2026-02-22)


### Bug Fixes

* **tasks:** correct map objective ownership and harden issue [#126](https://github.com/tarkovtracker-org/TarkovTracker/issues/126) regressions ([af5df94](https://github.com/tarkovtracker-org/TarkovTracker/commit/af5df9479d26fe32645d2a48c21cf27c567f5ad6))

## [1.12.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.12.2...v1.12.3) (2026-02-22)


### Bug Fixes

* **maps:** restore map tooltip links for wiki and tarkov.dev ([c6634a9](https://github.com/tarkovtracker-org/TarkovTracker/commit/c6634a9a1638e10614fadf471c617185b3353bd6))

## [1.12.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.12.1...v1.12.2) (2026-02-22)


### Bug Fixes

* preserve storyline progress in user_progress sanitizer ([#193](https://github.com/tarkovtracker-org/TarkovTracker/issues/193)) ([6bee534](https://github.com/tarkovtracker-org/TarkovTracker/commit/6bee5342e9faf022fa57c232b76be2fde21355a8))

## [1.12.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.12.0...v1.12.1) (2026-02-22)


### Bug Fixes

* **tasks:** align Lightkeeper filter counts with task list logic ([#192](https://github.com/tarkovtracker-org/TarkovTracker/issues/192)) ([2487591](https://github.com/tarkovtracker-org/TarkovTracker/commit/2487591c325430297bd28a6947c208bcd5300b8f))

# [1.12.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.11.0...v1.12.0) (2026-02-22)


### Bug Fixes

* address map summary PR review blockers ([4704381](https://github.com/tarkovtracker-org/TarkovTracker/commit/4704381c887cdfb58348715a3e0fea96aa099c0c))
* prepare nuxt eslint config in lint scripts ([4423b82](https://github.com/tarkovtracker-org/TarkovTracker/commit/4423b822ea60340777c8089a52921ed0ddf93704))
* sync api-gateway lockfile with package deps ([052ed0f](https://github.com/tarkovtracker-org/TarkovTracker/commit/052ed0fa1ac03c97902a604f88b8cba0908904d4))


### Features

* Adds a required equipment summary tracking per map ([e185baa](https://github.com/tarkovtracker-org/TarkovTracker/commit/e185baaa417d73b7b1793c7fcbcde45efe65d696))

# [1.11.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.10.1...v1.11.0) (2026-02-22)


### Bug Fixes

* localize EFT logs import messaging ([da4e4df](https://github.com/tarkovtracker-org/TarkovTracker/commit/da4e4dfc64c87d5e7347a60387b288d44e8ac7d4))


### Features

* add EFT logs import support ([483dc51](https://github.com/tarkovtracker-org/TarkovTracker/commit/483dc515e5135253bc380047cc89df138b0546dd))

## [1.10.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.10.0...v1.10.1) (2026-02-21)


### Bug Fixes

* gate nuxt dev-only modules outside production ([8898f58](https://github.com/tarkovtracker-org/TarkovTracker/commit/8898f5806fa1025f6ea958ec45af4ab2deda20bc))

# [1.10.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.9.0...v1.10.0) (2026-02-21)


### Bug Fixes

* **tasks:** allow expanding completed quest objectives when collapse pref is on ([ef8e18f](https://github.com/tarkovtracker-org/TarkovTracker/commit/ef8e18f1a067cc20f4ad742bd4adbfe01ea56c36)), closes [#181](https://github.com/tarkovtracker-org/TarkovTracker/issues/181)


### Features

* **drawer:** add settings link to navigation drawer ([56d7fb9](https://github.com/tarkovtracker-org/TarkovTracker/commit/56d7fb9e7a2c46e1f6546fc6b31bb1ad19ab4284))

# [1.9.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.8.2...v1.9.0) (2026-02-21)


### Bug Fixes

* **app:** apply pending auth profile team and test updates ([60821de](https://github.com/tarkovtracker-org/TarkovTracker/commit/60821de1076d8d4b10dd9386b38567940e3ebcc6))


### Features

* production readiness improvements with data management and review fixes ([c5e67ab](https://github.com/tarkovtracker-org/TarkovTracker/commit/c5e67ab4570646d04fb73d4788313169d2607fca))

## [1.8.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.8.1...v1.8.2) (2026-02-18)


### Bug Fixes

* **api:** forward streamer internal fetch headers in production ([b7182cd](https://github.com/tarkovtracker-org/TarkovTracker/commit/b7182cd24dc5e0fc3fe2411eda74b96702e984dc))

## [1.8.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.8.0...v1.8.1) (2026-02-18)


### Bug Fixes

* **streamer:** avoid false private overlay on protected internal fetch ([0c761c3](https://github.com/tarkovtracker-org/TarkovTracker/commit/0c761c3b7a759d80df4c86a8ca091dbb72b1c664))

# [1.8.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.7.0...v1.8.0) (2026-02-18)


### Bug Fixes

* **api:** harden shared profile and team endpoint caching ([6659dcd](https://github.com/tarkovtracker-org/TarkovTracker/commit/6659dcdf7832ac569eb632aecc95b0442124b688))
* **app:** harden supabase sync and oauth login flows ([6a5cd53](https://github.com/tarkovtracker-org/TarkovTracker/commit/6a5cd53af1a265828963b79dbd2382ad137ee3b8))
* **maps:** link objective tooltip title to wiki ([28ee9f1](https://github.com/tarkovtracker-org/TarkovTracker/commit/28ee9f15a7304938a5d7136b6ea2d65765b4a4be))
* **tasks:** override Duck Hunt duck pate objective icon ([f7a305d](https://github.com/tarkovtracker-org/TarkovTracker/commit/f7a305dcc5ebf4f65ee7ce2c343a37a10a37ae2e))


### Features

* **app:** add client and server error monitoring pipeline ([9d5637b](https://github.com/tarkovtracker-org/TarkovTracker/commit/9d5637ba4e26f16bd1119f0c50bc0c0c6aae1fce))
* **app:** add storyline chapter tracking and chapter card refactor ([c2ff064](https://github.com/tarkovtracker-org/TarkovTracker/commit/c2ff064fbd8960bbb2c9b5e263ec17aa076aa67d))

# [1.7.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.6.1...v1.7.0) (2026-02-17)


### Features

* **needed-items:** centralize settings and separate handover state ([4189ae2](https://github.com/tarkovtracker-org/TarkovTracker/commit/4189ae2dd8405d83c5b88074f43ca0e6c893d16f))

## [1.6.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.6.0...v1.6.1) (2026-02-17)


### Bug Fixes

* **import:** map memberCategory 1024 to unheard only ([79ae93f](https://github.com/tarkovtracker-org/TarkovTracker/commit/79ae93fb33d7a3cf6cd2296c9393e07786b2585f))

# [1.6.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.5.0...v1.6.0) (2026-02-17)


### Features

* show collapsible instructions on linked profile import card ([3678d53](https://github.com/tarkovtracker-org/TarkovTracker/commit/3678d534068bde0ae381927b881589aa303048e3))

# [1.5.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.4.0...v1.5.0) (2026-02-17)


### Features

* add tarkov.dev profile import, profile tabs, and map TS hardening ([6636661](https://github.com/tarkovtracker-org/TarkovTracker/commit/66366618b49e6ee84927a21f05c9f3be38008466))

# [1.4.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.3.6...v1.4.0) (2026-02-16)


### Features

* **maps:** add adjustable zone overlay opacity setting ([1c365e6](https://github.com/tarkovtracker-org/TarkovTracker/commit/1c365e6856bc8b25e5b5be397672d676786e410a))

## [1.3.6](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.3.5...v1.3.6) (2026-02-15)


### Bug Fixes

* **streamer:** forward host header on internal $fetch to pass API protection ([b1792fa](https://github.com/tarkovtracker-org/TarkovTracker/commit/b1792fab21e8bd18d191cba8011d837461abe844))

## [1.3.5](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.3.4...v1.3.5) (2026-02-15)


### Bug Fixes

* **profile:** align stats logic and add targeted tests ([e3e5970](https://github.com/tarkovtracker-org/TarkovTracker/commit/e3e59706a7ad7bd4dd94671d36d1f1eef70c84d1))

## [1.3.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.3.3...v1.3.4) (2026-02-15)


### Bug Fixes

* **profile:** exclude invalid/unreachable tasks from progression totals ([110807b](https://github.com/tarkovtracker-org/TarkovTracker/commit/110807b5e7857fa76a080e5d1d65c02a9ce24373))

## [1.3.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.3.2...v1.3.3) (2026-02-15)


### Bug Fixes

* **i18n:** add missing profile_sharing locale keys ([7a0b400](https://github.com/tarkovtracker-org/TarkovTracker/commit/7a0b4002d377a59162dd5346c5a8d1748bf90e1f))
* resolve shouldLog redeclaration conflicts ([ef259a0](https://github.com/tarkovtracker-org/TarkovTracker/commit/ef259a06fe4f2d976951a1ac940c718f28f0645b))

## [1.3.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.3.1...v1.3.2) (2026-02-15)


### Bug Fixes

* accept SB service key alias in runtime config ([c909493](https://github.com/tarkovtracker-org/TarkovTracker/commit/c909493a06b332250d13ad78709efedbd1a290ff))

## [1.3.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.3.0...v1.3.1) (2026-02-15)


### Bug Fixes

* **test:** add missing mock properties for useSupabaseSync return type ([0d56fc4](https://github.com/tarkovtracker-org/TarkovTracker/commit/0d56fc4ebf2d76fb12e6cfd7bc722c1dc47dca5b))

# [1.3.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.2.1...v1.3.0) (2026-02-15)


### Bug Fixes

* address remaining PR review issues ([ad0dc1c](https://github.com/tarkovtracker-org/TarkovTracker/commit/ad0dc1c81277b48879684282f03a9cbc36f55a0a))
* **tasks:** prevent early returns from skipping sort/sortDir sync ([37355f8](https://github.com/tarkovtracker-org/TarkovTracker/commit/37355f86db49d6a140647d4d2f712692016ade59))
* **tarkov-store:** stop repeated local ignored toast on refresh ([76ba925](https://github.com/tarkovtracker-org/TarkovTracker/commit/76ba9250c56229b260c37b98e04c69555e805fb7))


### Features

* **neededitems:** add filter type and sort validators ([5f8c138](https://github.com/tarkovtracker-org/TarkovTracker/commit/5f8c138742ae37df5e8ef2979d6431fefd27ba0c))
* add generic useRouteFilters composable ([6b22386](https://github.com/tarkovtracker-org/TarkovTracker/commit/6b223865d178c406d166633c497420da8d430924))
* **types:** add sort mode and direction validators ([2fe96d8](https://github.com/tarkovtracker-org/TarkovTracker/commit/2fe96d84dddfe0384d833ccafe54969bdad68fd1))
* **hideout:** add useHideoutRouteSync for URL filter state ([34f1a31](https://github.com/tarkovtracker-org/TarkovTracker/commit/34f1a317b3b7e2fd7af374efe98d315a421e267d))
* **hideout:** integrate URL filter sync into hideout page ([a995461](https://github.com/tarkovtracker-org/TarkovTracker/commit/a995461bc0679752e618bf717628f57799e5d84e))

## [1.2.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.2.0...v1.2.1) (2026-02-15)


### Bug Fixes

* **tasks:** address PR review — revert objective.item, truncate instead of drop, rename constant ([bdc2b5e](https://github.com/tarkovtracker-org/TarkovTracker/commit/bdc2b5e8733043fdf1c7f9f3bc37ad85a6ae80d8))
* **tasks:** cap any/sell objective item rendering ([23ba8b0](https://github.com/tarkovtracker-org/TarkovTracker/commit/23ba8b081f957fb464d9e0b68a16eeab781bef62))
* **tasks:** include objective.item in equipment aggregation ([210188c](https://github.com/tarkovtracker-org/TarkovTracker/commit/210188c5c299a458ed4e9c1738184839c16912ae))

# [1.2.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.1.0...v1.2.0) (2026-02-15)


### Bug Fixes

* add cycle detection to critical path walker and fix relative import ([c1a524d](https://github.com/tarkovtracker-org/TarkovTracker/commit/c1a524deba114371617d4c35ca6f748f93f3a5fd))
* **tests:** restore originalFetch assignment in kappa.test.ts ([3d72a29](https://github.com/tarkovtracker-org/TarkovTracker/commit/3d72a2938c388705cfb6ae95b9ba330134e6b176))


### Features

* add profile sharing, streamer overlay enhancements, and security hardening ([b745d63](https://github.com/tarkovtracker-org/TarkovTracker/commit/b745d6333bd41b24675b1e7ab98c273953b16f30))
* **settings:** create TaskDisplayCard, MapSettingsCard, and PrivacyCard components ([fc17b0b](https://github.com/tarkovtracker-org/TarkovTracker/commit/fc17b0b988df104af1eeb77c1c511d8a8230689a))
* implement confidence rating and pace dampening helpers ([4ac632e](https://github.com/tarkovtracker-org/TarkovTracker/commit/4ac632eac6ddbba174d6b7f8d3c432cd32c4835e))
* implement critical path floor calculation for kappa tasks ([7e2cb3b](https://github.com/tarkovtracker-org/TarkovTracker/commit/7e2cb3b4809c02211d6093428e0a3f946b17cbbe))
* **settings:** move API tokens to account page, add redirect notice ([02af671](https://github.com/tarkovtracker-org/TarkovTracker/commit/02af6710ebe399853d986e625413e71296e26ac8))
* **streamer:** polish overlay widget CSS — spacing, typography, animations ([f872177](https://github.com/tarkovtracker-org/TarkovTracker/commit/f87217769675a03baacf931ab3e0817a40d1379f))
* **ui:** restructure streamer tools config page into focused card sections ([c7f10ef](https://github.com/tarkovtracker-org/TarkovTracker/commit/c7f10ef4100f8b65dcda0d6801ab936cd4eb7679))
* **settings:** rewrite page as vertical card flow ([4f93d53](https://github.com/tarkovtracker-org/TarkovTracker/commit/4f93d53e1129e259165c0ac14a4378b366f8dc7f))
* wire critical path floor, dampening, and confidence into kappa projection ([1938dec](https://github.com/tarkovtracker-org/TarkovTracker/commit/1938dec8f97d0fe1c0d7d1002b6d252609938614))

# [1.1.0](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.0.4...v1.1.0) (2026-02-13)


### Bug Fixes

* **tasks:** catch map objective jump errors ([b0df877](https://github.com/tarkovtracker-org/TarkovTracker/commit/b0df877b64e44a47abf79d66c6a00d83b652a3ef))
* **tasks:** re-expand map panel on objective jump ([6ce11d3](https://github.com/tarkovtracker-org/TarkovTracker/commit/6ce11d3c7e5db4101c561bb0cd1c75b26f1ba392))


### Features

* **tasks:** add collapsible map panel and map time badges ([bae249f](https://github.com/tarkovtracker-org/TarkovTracker/commit/bae249f214c6ecc9b48aaa301053e1d66b3981b4))
* **app:** allow collapsing tasks in map view ([590fc84](https://github.com/tarkovtracker-org/TarkovTracker/commit/590fc84785eee633fc9c0f9d02fc505979f80c2a))
* **app:** allow collapsing tasks in map view ([bee55eb](https://github.com/tarkovtracker-org/TarkovTracker/commit/bee55eb9ddd71e2b7c01c7b4a850b04ee1cd3226))

## [1.0.4](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.0.3...v1.0.4) (2026-02-13)


### Bug Fixes

* **ci:** sync api-gateway lockfile with worker deps ([636e685](https://github.com/tarkovtracker-org/TarkovTracker/commit/636e685436c53a72f80c71a54ff2c510253eb11d))

## [1.0.3](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.0.2...v1.0.3) (2026-02-13)


### Bug Fixes

* **app:** differentiate objective defaults and harden user_system admin writes ([64fa239](https://github.com/tarkovtracker-org/TarkovTracker/commit/64fa239c48fa1319ade3175b1261fb66da7d3f4f)), closes [#98](https://github.com/tarkovtracker-org/TarkovTracker/issues/98)

## [1.0.2](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.0.1...v1.0.2) (2026-02-12)


### Bug Fixes

* use setLocale API for locale switching and add test coverage ([2348a0a](https://github.com/tarkovtracker-org/TarkovTracker/commit/2348a0a063b223492fa57b568ca9a80eeb931919))

## [1.0.1](https://github.com/tarkovtracker-org/TarkovTracker/compare/v1.0.0...v1.0.1) (2026-02-12)


### Bug Fixes

* **team-gateway:** validate UUID inputs and stop leaking DB errors to clients ([f573492](https://github.com/tarkovtracker-org/TarkovTracker/commit/f573492faea2a7f23ce7d028e15b3bf7c128caa0))

# 1.0.0 (2026-02-11)


### Bug Fixes

* add context menu focus styles ([4702c97](https://github.com/tarkovtracker-org/TarkovTracker/commit/4702c970f65c3ce89eb5d14d3398fa8fc0519820))
* **i18n:** add explicit useI18n imports and clipboard_copied locale keys ([4cbc468](https://github.com/tarkovtracker-org/TarkovTracker/commit/4cbc4689671461c35168cf2a7525e32212ad0c4e))
* add flex and min-height classes to trader card for improved layout ([791e726](https://github.com/tarkovtracker-org/TarkovTracker/commit/791e726f42760c2cdb685b1e63f2b3f8b34fbbff))
* **store:** add markTaskAsUncompleted and clear stale failed flags during repair ([c11f8a0](https://github.com/tarkovtracker-org/TarkovTracker/commit/c11f8a0aba5a72a97077ca710b8022ffdb16daac))
* **i18n:** add missing map spawn locale keys ([90b7b19](https://github.com/tarkovtracker-org/TarkovTracker/commit/90b7b1995a54821bcbc4979705710940d94ed37d))
* **tasks:** add missing task objective types module ([87116ee](https://github.com/tarkovtracker-org/TarkovTracker/commit/87116eefea6850b452a3ee2f37c59bb2a7a601e8))
* **nuxt.config:** add NUXT_SUPABASE_URL and NUXT_SUPABASE_ANON_KEY for improved configuration ([d85437e](https://github.com/tarkovtracker-org/TarkovTracker/commit/d85437eda9dd6a425faeafa3ea70061a4e6d901b))
* add optional chaining for icon prop and update icon type to optional ([c4b54bf](https://github.com/tarkovtracker-org/TarkovTracker/commit/c4b54bf0eb1be9fac414712981a6c8a6da5aa586))
* **api:** add request timeout to cache-meta and fix import alias ([28b1f52](https://github.com/tarkovtracker-org/TarkovTracker/commit/28b1f528e6aabb7872a6038d222a88092f952071))
* **api:** add retry logic and better error handling for tarkov.dev API ([dfbed88](https://github.com/tarkovtracker-org/TarkovTracker/commit/dfbed8822bee73bca86c7baec7dae8c429c98499))
* **ui:** add Tailwind utilities, fix styling, and use locale keys for ([f29e33f](https://github.com/tarkovtracker-org/TarkovTracker/commit/f29e33f7ddc3e3ab8e94e52f2530dcbba4257fe1))
* **settings:** add usage hint to Skills Management card ([f959ee1](https://github.com/tarkovtracker-org/TarkovTracker/commit/f959ee1d524796ebaeb723833fbb6c6ba29184ed)), closes [#28](https://github.com/tarkovtracker-org/TarkovTracker/issues/28)
* add VITE_ env var fallbacks to server runtime config ([5a84b27](https://github.com/tarkovtracker-org/TarkovTracker/commit/5a84b27df7dd7d955cc703d687130704f37e2389))
* address memory cache type safety and leak concerns ([3fd9fd6](https://github.com/tarkovtracker-org/TarkovTracker/commit/3fd9fd61aa03dcd939c87c506c5fff1caf0400f6))
* **security:** address security lints and tighten privileges in database views and functions ([560f286](https://github.com/tarkovtracker-org/TarkovTracker/commit/560f2864ebc3533c57c66ad6eb4139b007bf45a1))
* **tasks:** align global edge cases, map totals, and ordering ([50f2c03](https://github.com/tarkovtracker-org/TarkovTracker/commit/50f2c0360c973b3e65c0bfe53cada41cbdecb5d5))
* align toast/task fallbacks and map pan speed row typing ([b4b4672](https://github.com/tarkovtracker-org/TarkovTracker/commit/b4b4672b5b73ae4aa587697aa93937e0c327388b))
* allow showing completed objectives on map when filtering by completed/all tasks ([11f8e5c](https://github.com/tarkovtracker-org/TarkovTracker/commit/11f8e5cb12fad684053dfda224c6402ee3a3b508))
* **tasks:** always surface invalid-task status context ([051be2d](https://github.com/tarkovtracker-org/TarkovTracker/commit/051be2dd375335e119b37bd7e447393cf2b77f82))
* **ui:** apply CodeRabbit accessibility and style updates ([3e74a69](https://github.com/tarkovtracker-org/TarkovTracker/commit/3e74a6970df499d2f8338b78a6eb3429c73e315f))
* **needed-items:** apply shared prestige task filtering ([a6499e7](https://github.com/tarkovtracker-org/TarkovTracker/commit/a6499e7905296fd4ce3bc0aef1afe4f16625316f))
* apply task overlay to objectives and rewards ([2f160d3](https://github.com/tarkovtracker-org/TarkovTracker/commit/2f160d34d8f94ca17d4171a1886f2f1fe6130edb))
* avoid resuming stale sync controller ([9f5c3f3](https://github.com/tarkovtracker-org/TarkovTracker/commit/9f5c3f38b325e1741955a90e649a7b92f3aa5f1d))
* carry working changes onto feat/ui-improvements ([3d61a35](https://github.com/tarkovtracker-org/TarkovTracker/commit/3d61a35fa80558942488e3c5ddb9bcfa3695698d))
* change action buttons from soft to outline variant ([fd9dfe9](https://github.com/tarkovtracker-org/TarkovTracker/commit/fd9dfe9e5347e7138dfd44718ce340c1937a2405))
* **store:** change lastApiUpdateIds to a constant for better immutability ([648def5](https://github.com/tarkovtracker-org/TarkovTracker/commit/648def570e6fc4be4ed6435fffbc014fae9a6b1b))
* **settings:** clean up account card and improve test reliability ([c572f3e](https://github.com/tarkovtracker-org/TarkovTracker/commit/c572f3eaee217540e08def7c936fcbb85af5710a))
* **app:** clean up shell components and fix test imports ([651b194](https://github.com/tarkovtracker-org/TarkovTracker/commit/651b1942dcca69941dac116eace076f949182681)), closes [#tests](https://github.com/tarkovtracker-org/TarkovTracker/issues/tests)
* clear search filter when navigating to task via dependency link ([d86d08b](https://github.com/tarkovtracker-org/TarkovTracker/commit/d86d08b02daf9543eefdc29aec237a11b625a826)), closes [#65](https://github.com/tarkovtracker-org/TarkovTracker/issues/65)
* clear stale local state after account deletion ([e86e26d](https://github.com/tarkovtracker-org/TarkovTracker/commit/e86e26dbffb83efe5f62a7d5b8da7b797dcdeda6))
* comprehensive data loss prevention and sync reliability improvements ([d2b5219](https://github.com/tarkovtracker-org/TarkovTracker/commit/d2b5219b5fff13d370e94bb14278dafbde05f0f3)), closes [#71](https://github.com/tarkovtracker-org/TarkovTracker/issues/71)
* correct debounce import path in useSupabaseSync ([c4cb77d](https://github.com/tarkovtracker-org/TarkovTracker/commit/c4cb77dd5c4946d48abfcbe7fdf294d237b712db))
* correct doubled item counts for find+handover task objectives ([55f5917](https://github.com/tarkovtracker-org/TarkovTracker/commit/55f59173d0858d4122216edb0f0234c297d35e47))
* **skills:** correct in-game Endurance sort order ([0e8ed6c](https://github.com/tarkovtracker-org/TarkovTracker/commit/0e8ed6c9ab66f4fcfd27e17161c54806dc69627b))
* correct min-width value in NeededItemsFilterBar component ([1eadcc6](https://github.com/tarkovtracker-org/TarkovTracker/commit/1eadcc6bde197347932aa026077b97c898b5e9ab))
* correct trader level retrieval in isTraderReqMet function ([94973f4](https://github.com/tarkovtracker-org/TarkovTracker/commit/94973f41706a6a39d3cb2dfccaaea60cb4edf672))
* disable trader gating until trader data is ready ([0faab44](https://github.com/tarkovtracker-org/TarkovTracker/commit/0faab4410e0d983825eaeabad602c8f98419445d))
* **tasks:** distinguish fail vs uncomplete when reverting alternative tasks ([061028d](https://github.com/tarkovtracker-org/TarkovTracker/commit/061028d15d1f0b9c2b65fb33fd636541517dce8f))
* **i18n:** Duplicate page.api key at lines 280 and 455 causes translation loss. ([91d669d](https://github.com/tarkovtracker-org/TarkovTracker/commit/91d669d9bf357df6e7a181bbaa3c0cbb197e6183))
* **changelog:** enforce descending date order ([9c2cde7](https://github.com/tarkovtracker-org/TarkovTracker/commit/9c2cde7efca6a4870bcdd82bc31bde27e02e4ca4))
* **oauth:** enhance logging for authorization approval and error handling ([17232ea](https://github.com/tarkovtracker-org/TarkovTracker/commit/17232ea29f5a62781b9921ed71e275dcc44811f7))
* **oauth:** enhance logging for OAuth consent process ([b33ca57](https://github.com/tarkovtracker-org/TarkovTracker/commit/b33ca579fedf5cb18f9745b135bd398744f97c4b))
* **oauth:** enhance redirect handling in callback and login flows ([7622b66](https://github.com/tarkovtracker-org/TarkovTracker/commit/7622b6669ed90eecb6320a1c753f177255c562f1))
* **useInfiniteScroll:** enhance scroll handling and prevent rapid checks during scrolling ([13db6c7](https://github.com/tarkovtracker-org/TarkovTracker/commit/13db6c75639b83884040c8a4bfce668be1d595a7))
* enhance sync error messages with table context ([45992d4](https://github.com/tarkovtracker-org/TarkovTracker/commit/45992d45820d296b1cdca908b31f2d323894bd23))
* **tests:** enhance Vitest configuration for improved isolation and mock restoration ([42e6566](https://github.com/tarkovtracker-org/TarkovTracker/commit/42e6566391f4467a159506e77ef0ed9a31895bd4))
* ensure consistent level display across all UI components ([ba25d2e](https://github.com/tarkovtracker-org/TarkovTracker/commit/ba25d2efe1ab8921a3846fad83ff6120858a7613)), closes [#64](https://github.com/tarkovtracker-org/TarkovTracker/issues/64)
* **tests:** ensure NEW_BEGINNING_TASK_IDS is treated as a constant array ([ff84e4b](https://github.com/tarkovtracker-org/TarkovTracker/commit/ff84e4b2275effc7db74fd1622f8cccf653517cd))
* **i18n:** escape apostrophes in fr locale ([b071706](https://github.com/tarkovtracker-org/TarkovTracker/commit/b071706a3a04bd51c996235fef9b5a4694a8ce5f))
* expose overlay metadata and purge task caches ([ee54208](https://github.com/tarkovtracker-org/TarkovTracker/commit/ee542084f1119585e806b74316071466ca43cee2))
* **neededitems:** filter task objectives by user faction ([3af91dd](https://github.com/tarkovtracker-org/TarkovTracker/commit/3af91ddb03619cc899f535da03f3f915990f3afa))
* **i18n:** fix French locale issues ([1a809ce](https://github.com/tarkovtracker-org/TarkovTracker/commit/1a809ce1e4dd8089bd6fa79f949e9036ab00c7e4))
* **lighthouse:** format assertions for clarity and consistency ([cbb654a](https://github.com/tarkovtracker-org/TarkovTracker/commit/cbb654a7140c9ad4c7a1ef00ea4880b2f971e772))
* **locales:** format notAvailableDescription strings for consistency ([08e99b6](https://github.com/tarkovtracker-org/TarkovTracker/commit/08e99b66b4a3439129e24785124de3dbf5783b33))
* guard initial sync to avoid data loss ([f22be87](https://github.com/tarkovtracker-org/TarkovTracker/commit/f22be876deb9ca00728343ca6c703b5ed2430cfd))
* guard overlay deep merge and apply hideout corrections ([a20d7d6](https://github.com/tarkovtracker-org/TarkovTracker/commit/a20d7d6fc44464cefa309db7f6d6b3bae3f77f5b))
* handle filter changes more robustly by resetting store and managing initial load state ([c31baac](https://github.com/tarkovtracker-org/TarkovTracker/commit/c31baac202d8e18ec1dbe51e1788859fbe06dddd))
* **app:** handle game mode rollback failure and validate changelog dates ([4d11185](https://github.com/tarkovtracker-org/TarkovTracker/commit/4d11185b386d1505db973e2512af23836207c97c))
* handle null rewardItems entries from tarkov.dev API ([83214f5](https://github.com/tarkovtracker-org/TarkovTracker/commit/83214f57faeb553527d1d1adcd0b556761322dd3))
* handle undefined values in GPS coordinates check for map objectives ([5b9718a](https://github.com/tarkovtracker-org/TarkovTracker/commit/5b9718abf2e7a0a844cca59da874067d16ac7dfa))
* harden account deletion and sync flows ([1f7529d](https://github.com/tarkovtracker-org/TarkovTracker/commit/1f7529d78a445b2992ba05061f79047cc16002b7))
* harden cache and server utilities ([25f7161](https://github.com/tarkovtracker-org/TarkovTracker/commit/25f71612d2c02f30fdd37ea1d0b6132c73e051a6))
* harden failed task handling and manual fail flows ([1283b76](https://github.com/tarkovtracker-org/TarkovTracker/commit/1283b7675372814f3de611a38577fc9886de0cd3))
* **tasks:** harden prestige New Beginning task mapping ([734d212](https://github.com/tarkovtracker-org/TarkovTracker/commit/734d212ab2cf32f0398de4d5197809dbb0d368d7))
* **ui:** harden select menu property lookup and add drawer aria labels ([4fc0530](https://github.com/tarkovtracker-org/TarkovTracker/commit/4fc0530aa6db314fe7560e74da0f80f0a0db88f5))
* harden sync and team updates ([ed17fae](https://github.com/tarkovtracker-org/TarkovTracker/commit/ed17fae605936607898ef69727896dd19056b6c1))
* **security:** harden XSS prevention, accessibility, and OAuth lifecycle ([c60ed88](https://github.com/tarkovtracker-org/TarkovTracker/commit/c60ed88b02b34615c8d5068c7a68bbb0f20cdf3a))
* hide completed objectives from map display ([0e7a9b5](https://github.com/tarkovtracker-org/TarkovTracker/commit/0e7a9b5980979b727eb73f3e6c09ac2adf0d85bb))
* **app:** hide dashboard filter notice when progress is collapsed ([f046a4f](https://github.com/tarkovtracker-org/TarkovTracker/commit/f046a4f6275fdf9da45435846a8da64e2e0a6291))
* honor failed prereqs in invalidation ([a13e71f](https://github.com/tarkovtracker-org/TarkovTracker/commit/a13e71f1b9daa60618aab8e533feba05537c6441))
* **ui:** improve accessibility, security, and component consistency ([5323667](https://github.com/tarkovtracker-org/TarkovTracker/commit/532366705c2b00ae6d8804a739d081fe98df06cd))
* **lint-colors:** improve baseline handling and reordering of imports ([188f0c9](https://github.com/tarkovtracker-org/TarkovTracker/commit/188f0c9b182f88bd6d96b069bffe4134163e958d))
* **ui:** improve ContextMenuItem keyboard handling and update icons ([181c1eb](https://github.com/tarkovtracker-org/TarkovTracker/commit/181c1eba28d9ef7134587f2b2f9fcb668bee7e9b))
* **app:** improve error categorization in sync-maps script ([39cdc55](https://github.com/tarkovtracker-org/TarkovTracker/commit/39cdc550f5f3dcf8c51626156c1a1d9151b3a485))
* improve error handling and type safety in cache APIs ([719a75a](https://github.com/tarkovtracker-org/TarkovTracker/commit/719a75a8cf955037405922b6adc87a5c66f8ace9))
* improve error handling for debounced functions ([41ee4b5](https://github.com/tarkovtracker-org/TarkovTracker/commit/41ee4b5873259c57d3fa3af6210f96b5cab3d954))
* **oauth:** improve error handling for expired or processed authorization requests ([61a271b](https://github.com/tarkovtracker-org/TarkovTracker/commit/61a271bd30bb06e7fe2b3bed7556f61794eacfad))
* **app:** improve error handling, logging safety, and remove unused import ([ad28b81](https://github.com/tarkovtracker-org/TarkovTracker/commit/ad28b81b6197b3073d1737020605d1e6cb4b563a))
* **scripts:** improve floor ordering in sync-maps ([3dee175](https://github.com/tarkovtracker-org/TarkovTracker/commit/3dee17512ecdae708b956b9958fd0ab87975ff22))
* **neededitems:** improve infinite scroll reliability for fast scrolling ([f52c372](https://github.com/tarkovtracker-org/TarkovTracker/commit/f52c3721fd1b4642a5de1cfa8ac97b2d2dd99d09))
* **changelog:** improve load more UX, stats coverage, and server caching ([384208a](https://github.com/tarkovtracker-org/TarkovTracker/commit/384208a92de837fa87dc30b4ba74cd19b24df5d2))
* **oauth:** improve logging format for authorization details retrieval ([b7498f7](https://github.com/tarkovtracker-org/TarkovTracker/commit/b7498f7839ded9acea699a5ba1f1bb6522333c49))
* **tasks:** improve null safety and normalize locale keys ([2cccbeb](https://github.com/tarkovtracker-org/TarkovTracker/commit/2cccbeb6f7ff8a807d72a6ae199a15269f5ade73))
* improve popup management in LeafletMap and clean up TaskObjectiveItemGroup comments ([77bb9bc](https://github.com/tarkovtracker-org/TarkovTracker/commit/77bb9bc54b82f04789501b39278285074a6cd5be))
* **config:** improve redirect and robots.txt configuration ([7db92eb](https://github.com/tarkovtracker-org/TarkovTracker/commit/7db92ebbb448b810e6b83a383c9fe55ac620d634))
* improve task completion merge and objective type inference ([7452863](https://github.com/tarkovtracker-org/TarkovTracker/commit/745286391011a564d0d2c08b641e939ca138a7b0))
* improve TaskCard completed state visibility ([c643d46](https://github.com/tarkovtracker-org/TarkovTracker/commit/c643d46cd7a7aa98bf2811c20ce58e67beb94e96))
* improve team feature robustness and add RLS migration ([4f35ce3](https://github.com/tarkovtracker-org/TarkovTracker/commit/4f35ce3e67a9b76062e63dea084afb6feb145e38))
* improve test infrastructure ([2cd6c63](https://github.com/tarkovtracker-org/TarkovTracker/commit/2cd6c634ee9aafd31d9e0d61f55bfebe458a3d70))
* **maps:** improve tile layer cleanup and tooltip translations ([9bd2f20](https://github.com/tarkovtracker-org/TarkovTracker/commit/9bd2f2009c7e336e99193e16703b03a8a9d4424b))
* **supabase:** improve types and migration idempotency ([16e4e03](https://github.com/tarkovtracker-org/TarkovTracker/commit/16e4e036e1ebb8533508b29d717da98c26251bed))
* include Lightkeeper trader tasks in filters ([c566b8b](https://github.com/tarkovtracker-org/TarkovTracker/commit/c566b8bc3843ad77980fd7211baf82dc8461587b))
* **tasks:** isolate map stacking context from overlay drawer ([57db262](https://github.com/tarkovtracker-org/TarkovTracker/commit/57db26201ecdf450a5f7196ab1b51abd34ae0a50))
* **i18n:** keep external tool names in English for zh locale ([000e746](https://github.com/tarkovtracker-org/TarkovTracker/commit/000e74668b665cb3a4182785de8ba9dfa3e564e5))
* **ui:** keep release note order in dashboard changelog ([f32b35f](https://github.com/tarkovtracker-org/TarkovTracker/commit/f32b35fedefa6b977c9dd9041b42f756478ae434))
* **i18n:** localize task requirement and block/fail strings ([016d611](https://github.com/tarkovtracker-org/TarkovTracker/commit/016d611940b2f27399b5d21dc9b405eb6ecae594))
* **store:** log stale failed-flag cleanup context ([6edb6bb](https://github.com/tarkovtracker-org/TarkovTracker/commit/6edb6bbad1eb75139b8d9445f157c6245a379584))
* **tasks:** make Impact optionally respect active filters ([c63d979](https://github.com/tarkovtracker-org/TarkovTracker/commit/c63d979719d19bb635eef6ef5585e32c8d683341)), closes [#92](https://github.com/tarkovtracker-org/TarkovTracker/issues/92)
* **useTaskNotification:** make objectiveAction optional in handleAlternatives function ([eb4fb7f](https://github.com/tarkovtracker-org/TarkovTracker/commit/eb4fb7f4d683c0a8740136fe6a865887f9e7ce63))
* make task settings modal scrollable ([67979eb](https://github.com/tarkovtracker-org/TarkovTracker/commit/67979eb1803f1cb0537a82e97872697f492edb20))
* **oauth:** make user and scope properties optional in authorization details ([851b92c](https://github.com/tarkovtracker-org/TarkovTracker/commit/851b92c95fbb2c303cde6b8d6dc0a7c7c57c0b7f))
* merge overlay patches for id arrays ([67a75f3](https://github.com/tarkovtracker-org/TarkovTracker/commit/67a75f315430b38715c0c263cedffbdb05058862))
* normalize task objectives ([5669f2c](https://github.com/tarkovtracker-org/TarkovTracker/commit/5669f2ca7776ecc89bdc30b5793b67111b361ba4))
* Normalize team gateway paths for robustness and align team creation/join parameters to `join_code`. ([eefb43c](https://github.com/tarkovtracker-org/TarkovTracker/commit/eefb43cd478b27dd4481bcc879a397932e703c98))
* optimize ResizeObserver with debounce and error handling ([2a95ed5](https://github.com/tarkovtracker-org/TarkovTracker/commit/2a95ed57b190ecfd78a4270a17ca9d6a38ac4576))
* **deps:** patch @modelcontextprotocol/sdk cross-client data leak in MCP plugins ([eee9fbc](https://github.com/tarkovtracker-org/TarkovTracker/commit/eee9fbc83d97c865fd1f3a6e23d07e5c25b0453f))
* **deps:** patch axios DoS vulnerability (GHSA-43fc-jf86-j433) ([0f1ddf1](https://github.com/tarkovtracker-org/TarkovTracker/commit/0f1ddf11debfb0c45171c7acbffabadd0596e07e))
* **tasks:** preserve manual failure state during repair ([1305f4a](https://github.com/tarkovtracker-org/TarkovTracker/commit/1305f4ad0afd0534bed519a834b7765ca14c4079))
* **tasks:** preserve status backgrounds for global accent, fix es.json5 consistency ([80f8b4e](https://github.com/tarkovtracker-org/TarkovTracker/commit/80f8b4ee7a0cf1c66781d02e8ded0dd26f8b0125))
* **tasks:** preserve status borders for global accent ([2dae3ce](https://github.com/tarkovtracker-org/TarkovTracker/commit/2dae3ce2aef31e2cc32ab772a69090e212bd8251))
* **tasks:** prevent hidden teammate mutations under hide-all ([a9fb665](https://github.com/tarkovtracker-org/TarkovTracker/commit/a9fb66517fb4bc89781eb9253e8aa9f17eee08d3))
* **useInfiniteScroll:** prevent multiple queued nextTick/rAF chains during rapid scroll ([0145efc](https://github.com/tarkovtracker-org/TarkovTracker/commit/0145efcad7a24705ead02aab469ed649927a55b3))
* prevent nav drawer content from shrinking on short viewports ([87260ef](https://github.com/tarkovtracker-org/TarkovTracker/commit/87260efc37d87859c0b802bfafbd19f3299802a1))
* prevent race condition in debounce function by capturing local resolve/reject handlers ([4ca9a39](https://github.com/tarkovtracker-org/TarkovTracker/commit/4ca9a39f2eb8c9f3719f97c07326d4898fd3d58c))
* prevent task objective markers from rendering behind the map svg ([03a4990](https://github.com/tarkovtracker-org/TarkovTracker/commit/03a4990d2cfd37c7886b47d1bdc5f797a8e7c773))
* purge legacy user storage key ([ed64d15](https://github.com/tarkovtracker-org/TarkovTracker/commit/ed64d150fdd3546600ad1273fa5915740e8b447f))
* **tasks:** reactively update map when global tasks filter is toggled ([f7cd5e5](https://github.com/tarkovtracker-org/TarkovTracker/commit/f7cd5e58776e33ecf34401d8c54515567b2684d1))
* **hideout:** read calculated skill levels for requirement validation ([3b8c8ac](https://github.com/tarkovtracker-org/TarkovTracker/commit/3b8c8acc5699842e6ebde15f77bc382701a07d6e))
* reduce AppBar height from h-16 to h-11 ([45ada46](https://github.com/tarkovtracker-org/TarkovTracker/commit/45ada46d1875c66eba4d5094e65c0634add20fdf))
* **test:** reduce test duplication and improve descriptions ([4a6418c](https://github.com/tarkovtracker-org/TarkovTracker/commit/4a6418c77b577a535ae75ff569eb7448ad108418))
* **test:** refactor createMockUseNeededItems grouped items logic ([f832534](https://github.com/tarkovtracker-org/TarkovTracker/commit/f832534bbfadc84f522f3f3ba20b539938d46491))
* **oauth:** refactor Supabase client usage for improved session handling ([0ce5b30](https://github.com/tarkovtracker-org/TarkovTracker/commit/0ce5b3053ce2e6000a62f5c2c34be87d79dd0336))
* refine task list filtering and scroll behavior ([a47f086](https://github.com/tarkovtracker-org/TarkovTracker/commit/a47f0867e17febb4d4e207e436a7808e7e2f531e))
* **tasks:** refresh visible list immediately after task actions ([5d0e577](https://github.com/tarkovtracker-org/TarkovTracker/commit/5d0e577357f15c841a190f9479d3103825cc6e6e))
* remove delay between "jump to map" and map element being selected ([4fcf6f0](https://github.com/tarkovtracker-org/TarkovTracker/commit/4fcf6f037237b9b692b23e155873e24e742feee2))
* **nuxt:** remove prerendering for index page ([720fd04](https://github.com/tarkovtracker-org/TarkovTracker/commit/720fd0401fb43c5e00846bcd9165ea21124fa355))
* **oauth:** remove unused Supabase client reference in consent.vue ([989f7b6](https://github.com/tarkovtracker-org/TarkovTracker/commit/989f7b6bc9c6a3d610e62b8786f5b06d9a48fe44))
* remove Windows-specific path from .gitignore ([fbacfc3](https://github.com/tarkovtracker-org/TarkovTracker/commit/fbacfc36c6c033185b037a076e30774591d2d887))
* **config:** repair typecheck ([d69ca0b](https://github.com/tarkovtracker-org/TarkovTracker/commit/d69ca0b82c30fd78face69794fa01636b68d7944))
* **tasks:** replace async components with static imports in TaskInfo to fix tooltip ref error ([c9c4f0c](https://github.com/tarkovtracker-org/TarkovTracker/commit/c9c4f0cc69d8cbfd8bba12e532b49d5b1d34c153))
* replace wrangler with serve for Lighthouse CI preview server ([7d2961c](https://github.com/tarkovtracker-org/TarkovTracker/commit/7d2961c14ac00a5f498163fa4e336553c4f29537))
* reset legacy storage keys and drop dev host ([9052d2a](https://github.com/tarkovtracker-org/TarkovTracker/commit/9052d2a28ffb13b7446e713e9308e6b78eeacf76))
* **app:** resolve changelog typecheck errors ([49f7257](https://github.com/tarkovtracker-org/TarkovTracker/commit/49f7257401a0b82591bfb12bc2176987da6aa2ce))
* resolve CI failures in PR [#136](https://github.com/tarkovtracker-org/TarkovTracker/issues/136) ([1ced0ad](https://github.com/tarkovtracker-org/TarkovTracker/commit/1ced0ad1a777ea1d462472fe84069cc59d47ead2)), closes [#imports](https://github.com/tarkovtracker-org/TarkovTracker/issues/imports)
* resolve ESLint errors across codebase ([e96db47](https://github.com/tarkovtracker-org/TarkovTracker/commit/e96db47f702699cf1aacd1cc9d985c80350e17bf))
* **app:** resolve hideout status, objective count, and preferences sync bugs ([611df69](https://github.com/tarkovtracker-org/TarkovTracker/commit/611df695d315e42515d07ba78deb931b48f46311))
* resolve Jump to Map functionality for task objectives ([52d7ea5](https://github.com/tarkovtracker-org/TarkovTracker/commit/52d7ea53a45e602b7d260f5f59c47fcc2d78ab31))
* **app:** resolve preferences sync race condition and simplify metadata initialization ([129df5d](https://github.com/tarkovtracker-org/TarkovTracker/commit/129df5df9abc777e145ac5fabce1bd77c998a394))
* **settings:** resolve privacy mode infinite loading and add cooldown ([a775cc3](https://github.com/tarkovtracker-org/TarkovTracker/commit/a775cc3bcfac2a0d7141250e78622df5461ebb7c))
* resolve Ref unlock gating and migrate legacy task completions ([af3e707](https://github.com/tarkovtracker-org/TarkovTracker/commit/af3e707379081ca35cab00b989a9870e0146cf79))
* Resolve RLS recursion and broaden select policy for team memberships, and improve settings page robustness. ([ce66cfa](https://github.com/tarkovtracker-org/TarkovTracker/commit/ce66cfad32a53f78460e4bd98d663dec8dfa11f2))
* resolve strict type errors in progress completion handling ([9de7088](https://github.com/tarkovtracker-org/TarkovTracker/commit/9de70882d03b4f9b5361a7750e2a2aed0926d4c5))
* **app:** resolve timing, state, and correctness bugs across features ([28a543e](https://github.com/tarkovtracker-org/TarkovTracker/commit/28a543e625893b3447f633e95819951a0dc45c9d))
* **app:** resolve TypeScript errors in api-protection and logger ([456255c](https://github.com/tarkovtracker-org/TarkovTracker/commit/456255c71a699bee783b7c85efddb061005cac25))
* resolve z-index context issue where map overlaps nav drawer ([1ed8b88](https://github.com/tarkovtracker-org/TarkovTracker/commit/1ed8b88f8484720a0b2c65b63dcd0404a963e81d))
* **tasks:** respect manual fail flag in repair and normalization ([c145844](https://github.com/tarkovtracker-org/TarkovTracker/commit/c145844a17ddbf9ac6b4f38b7b2f284f6ed9e88a))
* restore objective item icon fallback ([6d04665](https://github.com/tarkovtracker-org/TarkovTracker/commit/6d04665db395365f62f606a52399a03f326c33fb))
* **app:** retry preference sync for multiple missing columns ([2af4dca](https://github.com/tarkovtracker-org/TarkovTracker/commit/2af4dca0645bd5cd58b8c493433e77cd8fd542a3))
* sanitize sensitive table errors in account deletion logs ([d205ceb](https://github.com/tarkovtracker-org/TarkovTracker/commit/d205cebcd75ff387d7bb3c8cbbe49fdc5480252b))
* simplify manual level editing tooltip and button logic ([66be923](https://github.com/tarkovtracker-org/TarkovTracker/commit/66be92325b055a8972b7c6e5935b314ab5375484))
* **i18n:** standardize task terminology and add Found in Raid translations ([6ffc27a](https://github.com/tarkovtracker-org/TarkovTracker/commit/6ffc27a32f21d9ad1165f41920edd14881e80272)), closes [#109](https://github.com/tarkovtracker-org/TarkovTracker/issues/109)
* streamline needed items visibility ([cfaacb5](https://github.com/tarkovtracker-org/TarkovTracker/commit/cfaacb546b81a3666b18bbbc4c31adee4f02acc0))
* **oauth:** streamline Supabase client usage in consent.vue ([e2ec606](https://github.com/tarkovtracker-org/TarkovTracker/commit/e2ec606b5a72521a530caf740b68a04979d1c2e5))
* **test:** strengthen assertions and reduce test fragility ([b5b7362](https://github.com/tarkovtracker-org/TarkovTracker/commit/b5b73629a487be77d91c2e1ffc7ce5a579dbd5b6))
* **settings:** support decimal skill input precision ([#160](https://github.com/tarkovtracker-org/TarkovTracker/issues/160)) ([17d7107](https://github.com/tarkovtracker-org/TarkovTracker/commit/17d710762a2af438ff3d7586e75cbdec11f7fae5)), closes [#159](https://github.com/tarkovtracker-org/TarkovTracker/issues/159)
* suppress false progress merge toast for self-origin sync ([aa7903d](https://github.com/tarkovtracker-org/TarkovTracker/commit/aa7903da98a8fdc529bde6715e3eeed514ba05aa))
* sync derived level to database when automatic level calculation is enabled ([9317e8b](https://github.com/tarkovtracker-org/TarkovTracker/commit/9317e8b275f07ab19efe9ca459475c0d04739c58))
* **maps:** sync Interchange bounds with tarkov.dev ([a5954e6](https://github.com/tarkovtracker-org/TarkovTracker/commit/a5954e63ccbcaf3c7c36c4fa4050ce5f965fab5f))
* Synchronize user team membership in `user_system` and client store when attempting to create or join a team. ([961877e](https://github.com/tarkovtracker-org/TarkovTracker/commit/961877ee5d5ec3a3374e8affc13d908c87e2b588))
* task badge count does not update according to task preferences. ([#132](https://github.com/tarkovtracker-org/TarkovTracker/issues/132)) ([a68c6a0](https://github.com/tarkovtracker-org/TarkovTracker/commit/a68c6a018894657a820bf9210860c0b247af0490))
* **tasks:** treat failed tasks as incomplete for impact scoring ([c4f374e](https://github.com/tarkovtracker-org/TarkovTracker/commit/c4f374ea4697120c038e4926bdd3f74dbdf26626))
* tune api-gateway rate limiting and CORS ([af83d3b](https://github.com/tarkovtracker-org/TarkovTracker/commit/af83d3bb252038335f6005d2d59c2608c315b9dc))
* **deps:** update @unhead/vue and @cloudflare/workers-types to latest versions ([3237809](https://github.com/tarkovtracker-org/TarkovTracker/commit/323780946ab6db5abab957cb8e58bab8e9931db2))
* update comments, formatting, and loading screen logic ([73fa6d0](https://github.com/tarkovtracker-org/TarkovTracker/commit/73fa6d0c0e3d77f9c5c379f76d52565bd1ee81f1))
* **config:** update migrations and database types for preferences and security ([db2dd3e](https://github.com/tarkovtracker-org/TarkovTracker/commit/db2dd3e354c17e3464c469e2c48e4596cdd4fede))
* **ui:** update nav drawer behavior ([4f4d705](https://github.com/tarkovtracker-org/TarkovTracker/commit/4f4d7056436041b3988b5b9a3defb2c8b2e8cbd2))
* **dependencies:** update package versions for @cloudflare/workers-types, @types/node, happy-dom, and supabase ([f24b017](https://github.com/tarkovtracker-org/TarkovTracker/commit/f24b01773084db30f729e52ab6518878eba5dda5))
* update transform type to allow null return in SupabaseSyncConfig ([31cab8b](https://github.com/tarkovtracker-org/TarkovTracker/commit/31cab8b763483298555d4ac9175bceec2e803b13))
* **tasks:** use direct parents instead of transitive predecessors for locked count ([05dc056](https://github.com/tarkovtracker-org/TarkovTracker/commit/05dc0566687b2970e032411b065d790572f68c06))
* use function-based $patch for reset to fully replace nested state ([ce4f8e2](https://github.com/tarkovtracker-org/TarkovTracker/commit/ce4f8e293289bee3e13516258576b8b3234fa6e3))
* use ResizeObserver to handle container resizing and fix centering during init ([352dfc7](https://github.com/tarkovtracker-org/TarkovTracker/commit/352dfc7410460cac42234130a394393775dcc591))
* use solid (default) variant for action buttons ([53613b9](https://github.com/tarkovtracker-org/TarkovTracker/commit/53613b9d917582d66d8dc512ea9249e925701fa6))
* use useRuntimeConfig for Supabase credentials in team/members API route ([4e52e5a](https://github.com/tarkovtracker-org/TarkovTracker/commit/4e52e5a420587e04d4a8767a0c5c93f374c121d4))
* **test:** verify prototype pollution throws with descriptive message ([d61f704](https://github.com/tarkovtracker-org/TarkovTracker/commit/d61f704092e307fa850dace235f9a164c60ad19b))


### Features

* add admin panel with cache management and audit logging ([30d1b10](https://github.com/tarkovtracker-org/TarkovTracker/commit/30d1b10008396185fe648b4be68bb12645b7948e))
* add api gateway and game-mode token prefixes ([9ec709b](https://github.com/tarkovtracker-org/TarkovTracker/commit/9ec709b1d4e438e30ef26562132e32ade3592cc9))
* add api subdomain routes ([ee2e51c](https://github.com/tarkovtracker-org/TarkovTracker/commit/ee2e51c6b4a80c936b01fec8f040bb1ec3902fc9))
* add BaseProgressBar component and user preferences migration ([dea10a0](https://github.com/tarkovtracker-org/TarkovTracker/commit/dea10a0ed2fceb092d5bf9b798ce4624da7fa903))
* **app:** add changelog feature and dismissable dashboard notice ([2565bd7](https://github.com/tarkovtracker-org/TarkovTracker/commit/2565bd71b0667ab83ce16bd5556025c7b4e23e2a))
* **i18n:** add Chinese translations and translation script ([b8f7c36](https://github.com/tarkovtracker-org/TarkovTracker/commit/b8f7c3678dcd5c0eb9d8e182961ebcb448b7528d))
* **ci:** add CI/CD automation, git hooks, and dev tooling ([#142](https://github.com/tarkovtracker-org/TarkovTracker/issues/142)) ([0fe81d9](https://github.com/tarkovtracker-org/TarkovTracker/commit/0fe81d9fdae9dc3a286bdff4522d2ecb6d43b625))
* add Claude plugin with Tarkov MCP servers ([12e1f94](https://github.com/tarkovtracker-org/TarkovTracker/commit/12e1f94500ba78522234c7c6a2e199be04f69051))
* **traders:** add click-to-filter navigation and fix display issues ([ff6df3a](https://github.com/tarkovtracker-org/TarkovTracker/commit/ff6df3af9b58ba9e4c906d8f6d574d8a572f7390))
* add Cloudflare Worker for team API gateway ([7a9befe](https://github.com/tarkovtracker-org/TarkovTracker/commit/7a9befee6a154ae0a7a8137f677a245d1ac30cac))
* **tests:** add comprehensive unit tests for various components and utilities ([14d92ca](https://github.com/tarkovtracker-org/TarkovTracker/commit/14d92ca6525755da975024016230b5c3a0675d83))
* **hideout:** add configurable prerequisite filters ([138d4d7](https://github.com/tarkovtracker-org/TarkovTracker/commit/138d4d75bea571f5374ca873f43e7e90fe51b918))
* **tasks:** add context menu to task dependency links and improve deep linking ([985676a](https://github.com/tarkovtracker-org/TarkovTracker/commit/985676aca8fa8076f4480d563b9d170a8f9e6ee7))
* **neededitems:** add context menu with wiki and tarkov.dev links ([9cfb42d](https://github.com/tarkovtracker-org/TarkovTracker/commit/9cfb42d0e4d78180ce7c49ecd52e1d477c84584a))
* add Deno stubs and configuration for Supabase functions ([d1075c9](https://github.com/tarkovtracker-org/TarkovTracker/commit/d1075c9f76aa0f8d0779b75f0df346bb7b425ed6))
* add error logging to error page component ([8121a12](https://github.com/tarkovtracker-org/TarkovTracker/commit/8121a12d62177eedb310300f8adf8cc0f5569f9f))
* add experimental payload extraction configuration to nuxt.config.ts ([73670ff](https://github.com/tarkovtracker-org/TarkovTracker/commit/73670ffeedbfe141567bee2ae21626cff61c97c6))
* **team:** add exponential backoff retry for teammate stores ([c4f803d](https://github.com/tarkovtracker-org/TarkovTracker/commit/c4f803d543dd481523b3856de074d326558bd0d9))
* **api-docs:** add favicon link to API documentation ([3ce7bef](https://github.com/tarkovtracker-org/TarkovTracker/commit/3ce7bef1df17a014587357bd3d3796a5090b666f))
* add formatting and linting guideline to repository instructions ([f91f33c](https://github.com/tarkovtracker-org/TarkovTracker/commit/f91f33c9b8d578182534546069532680897df1af))
* add game mode separation for teams (PvP/PvE) ([e1624cd](https://github.com/tarkovtracker-org/TarkovTracker/commit/e1624cd442cf9c9c5c2c8b8fe8894a85d5fd8ab2))
* add gateway fallback support to team API composable ([5054822](https://github.com/tarkovtracker-org/TarkovTracker/commit/50548225b421d25ac1f3e6399134a4351e6f6716))
* **changelog:** add GitHub API rate-limit tracking and localStorage caching ([9b6d2b6](https://github.com/tarkovtracker-org/TarkovTracker/commit/9b6d2b6f619c97fce13e3630a915580307b133c9))
* add GitHub as an OAuth provider and update related components ([99559f3](https://github.com/tarkovtracker-org/TarkovTracker/commit/99559f35b77bab678569bfd9734de43300d096a8))
* **tasks:** add global accent variant to task cards ([2c579f8](https://github.com/tarkovtracker-org/TarkovTracker/commit/2c579f84616b60e24d74b2a2daa55b2fd97e7dd8))
* add Google OAuth as login provider ([3a29bd2](https://github.com/tarkovtracker-org/TarkovTracker/commit/3a29bd2a5b542ad7e9a484ad9fdb47d44240a4cc))
* add graphql configuration files to .gitignore ([44d411f](https://github.com/tarkovtracker-org/TarkovTracker/commit/44d411fbc6479073719bff41dfc63cc37dd89e9f))
* **maps:** add grid-based PMC spawn clustering with zoom-dependent rendering ([91b84e0](https://github.com/tarkovtracker-org/TarkovTracker/commit/91b84e09be38cd265ada3149dcc599a9a3febd81)), closes [#84](https://github.com/tarkovtracker-org/TarkovTracker/issues/84)
* add hideout items dashboard card, gateway resilience, and needed-items route sync ([ef51ab5](https://github.com/tarkovtracker-org/TarkovTracker/commit/ef51ab5f6bf61321c07b0a5800091d2bb5ede38e))
* **i18n:** add hideout prereq confirmation strings ([c79613a](https://github.com/tarkovtracker-org/TarkovTracker/commit/c79613a6ddd906d4f91698d3223b246314232d04))
* **app:** add hideout prereq preferences and preference migration ([84e96b4](https://github.com/tarkovtracker-org/TarkovTracker/commit/84e96b412f434279b425635ca17eda51a732b730))
* Add hideout station anchor links and refactor requirement count management. ([5c183da](https://github.com/tarkovtracker-org/TarkovTracker/commit/5c183dae56fd525225a72baf4548b6bc61873be7))
* add holiday effects with toggle ([84ad13f](https://github.com/tarkovtracker-org/TarkovTracker/commit/84ad13ffba93bca2216b6fbba58184e6ec798498))
* add interactive Leaflet map system with floor switching ([32ff63e](https://github.com/tarkovtracker-org/TarkovTracker/commit/32ff63ee1b031e4ea89d6f5fea9fd12accc5f8b7))
* **neededitems:** add item grouping, FIR filtering, and improved card layouts ([4c5847e](https://github.com/tarkovtracker-org/TarkovTracker/commit/4c5847e12d258f213c7275791d9938acaabc496c))
* **api:** add items-lite endpoint and refactor data fetching ([57bfb1c](https://github.com/tarkovtracker-org/TarkovTracker/commit/57bfb1cbc145f1471e42124f318f708f9d107409))
* **maps:** add map color and pan-speed preferences ([0bacf37](https://github.com/tarkovtracker-org/TarkovTracker/commit/0bacf37d3615b7663802d754349ca2284f2a8cfb))
* add missing user_preferences columns for client sync ([cae0662](https://github.com/tarkovtracker-org/TarkovTracker/commit/cae0662531a193a1196c2dca9c11ad785a443970))
* **app:** add module completion and currency exclusion to dashboard hideout stats ([9a18731](https://github.com/tarkovtracker-org/TarkovTracker/commit/9a18731d23fc1ebe25bfddfc6b075cc1cc154b16))
* **app:** add offline mode support and UI improvements ([8c1bc66](https://github.com/tarkovtracker-org/TarkovTracker/commit/8c1bc66293ba45643f7f9a218247f7670a1f780d))
* **api-gateway:** add OpenAPI documentation and update routing for API endpoints ([99e627f](https://github.com/tarkovtracker-org/TarkovTracker/commit/99e627f8725a889a1ac0ba7b649eb802d09d52c5))
* add OpenAPI validation script and update OpenAPI spec ([3356206](https://github.com/tarkovtracker-org/TarkovTracker/commit/33562065e90ec50b1cda8850f3914998c92ad101))
* add performance instrumentation for debugging and profiling ([531b32f](https://github.com/tarkovtracker-org/TarkovTracker/commit/531b32f2bfc7ac8e6488b8aed1caa4dde241117c))
* **tasks:** add QuestObjectivesSkeleton loading placeholder component ([615eaf9](https://github.com/tarkovtracker-org/TarkovTracker/commit/615eaf9caf54f9412f2d2b5ece06ae788b7b2500))
* add real-time task sync for team members ([a76dfa6](https://github.com/tarkovtracker-org/TarkovTracker/commit/a76dfa651dc2ce39e2cee9b3e3dddaef02320c00))
* add SEO improvements, loading screen, and automatic level calculation ([851ad91](https://github.com/tarkovtracker-org/TarkovTracker/commit/851ad91353c816f1bcf604ffcc31028e6b7600ce))
* **cache:** add server-side cache purge synchronization ([7087f3b](https://github.com/tarkovtracker-org/TarkovTracker/commit/7087f3bf1708a182c5afd4357436297d0b0317b9))
* **ui:** add task pin tooltip and refine discord hover color ([959b572](https://github.com/tarkovtracker-org/TarkovTracker/commit/959b57293f7c5f9542e795f623795309745c3594))
* **tasks:** add task settings modal with filter and appearance options ([f98b47f](https://github.com/tarkovtracker-org/TarkovTracker/commit/f98b47fd1800917eff065b4a2f16e8a2794f267e))
* add task sorting controls ([4ea1519](https://github.com/tarkovtracker-org/TarkovTracker/commit/4ea15190a36e854c071b8a5716450c171ce6c834))
* add team API response type definitions ([775112d](https://github.com/tarkovtracker-org/TarkovTracker/commit/775112dad2ebea43a9eec0298863ebe5e113edae))
* add team progress endpoint and do rate limiter ([3f05817](https://github.com/tarkovtracker-org/TarkovTracker/commit/3f058172c521778bbe8b5951e08123a84c70bedb))
* **i18n:** add teammate retry toast and needed-items SEO locale keys ([f5ab736](https://github.com/tarkovtracker-org/TarkovTracker/commit/f5ab736ed198800f04ee445639743b9fbe2dbd83))
* **maps:** add tile fallback URLs with automatic error recovery ([dc48d6d](https://github.com/tarkovtracker-org/TarkovTracker/commit/dc48d6d44670b6e50f03ef7a9ed7a5d42b8bc092))
* add tooltip to TaskFilterBar settings button and update test stubs ([d155db8](https://github.com/tarkovtracker-org/TarkovTracker/commit/d155db80a0a7488f1328f92af2b797a8eefb7329))
* **tasks:** add tooltips for minimum player level and quest requirements ([af21657](https://github.com/tarkovtracker-org/TarkovTracker/commit/af2165770c5670fdcb67379e6a84227d1e7d8c34))
* Add trader display order and enhance task objective handling ([00c2b57](https://github.com/tarkovtracker-org/TarkovTracker/commit/00c2b5716d45eec481c8294063d4628070747a22))
* **tasks:** add trader quest dependency graph view ([a549c4e](https://github.com/tarkovtracker-org/TarkovTracker/commit/a549c4e3c3e58e752079e8b915a4324c7d567fed))
* Add Traders page, enhance needed item tracking logic, and implement UI/UX improvements with new components and image optimizations. ([72fa574](https://github.com/tarkovtracker-org/TarkovTracker/commit/72fa5749e72a99b83b97bf41dc3425f7d23acae5))
* add type guard for ID-keyed arrays and improve ID handling in merge functions ([8ac0ee7](https://github.com/tarkovtracker-org/TarkovTracker/commit/8ac0ee75f94555ef42f5de4e236ead2b0cc1f391))
* Add UI and logic for managing team display names, including new localization strings. ([4151579](https://github.com/tarkovtracker-org/TarkovTracker/commit/4151579b79afc36aac95b9769cae887b4f5e66ff))
* add user preferences for task filters and UI improvements ([b35096b](https://github.com/tarkovtracker-org/TarkovTracker/commit/b35096bf6c5f82e45bfeb693eebd226f435f660e))
* add utilities, types, and color linting scripts ([20309a5](https://github.com/tarkovtracker-org/TarkovTracker/commit/20309a52a29e733d29dd14756a5ec9ef28063e6b))
* add XP/skill calculation, prestige system, and major UI improvements ([37acbf8](https://github.com/tarkovtracker-org/TarkovTracker/commit/37acbf81113860a31a503b0ff2f99a94d63e4ce1))
* **maps:** add zoom speed control ([358ecf7](https://github.com/tarkovtracker-org/TarkovTracker/commit/358ecf7aba3bbc2d4a1ad2e321f72499e900a12f))
* **i18n:** added Chinese translations with English locale ([4dccca7](https://github.com/tarkovtracker-org/TarkovTracker/commit/4dccca7b5bc5a3f4ad369a071b119d3cde6100a2))
* **tasks:** Added task keys full name and hover copy name button ([#131](https://github.com/tarkovtracker-org/TarkovTracker/issues/131)) ([48780c7](https://github.com/tarkovtracker-org/TarkovTracker/commit/48780c7846e0ffca3882d8066704092ca7ef527f))
* allow 'password' as an alias for 'join_code' in team creation and joining functions. ([9e7cd01](https://github.com/tarkovtracker-org/TarkovTracker/commit/9e7cd01f1d8184013a3c4c4232f32ba967c42b99))
* compact skills settings and polish UI ([6f150ba](https://github.com/tarkovtracker-org/TarkovTracker/commit/6f150ba6baeca854de63e0dba70a136548e40cf2))
* **dashboard:** consolidate update notice and compact filter indicator ([7641893](https://github.com/tarkovtracker-org/TarkovTracker/commit/7641893e4b9873b3157cdefacf8843f223b29ccc))
* disable prestige in PVE mode and enhance overlay task injection ([cbd5cd9](https://github.com/tarkovtracker-org/TarkovTracker/commit/cbd5cd921eed32b0592c0f5f9208bc039bcebc0e))
* disable smooth scroll for window-scrolled pages ([503fd64](https://github.com/tarkovtracker-org/TarkovTracker/commit/503fd64d2d2e2b3ee9ef407efd6595c137f7c5e1))
* **tasks:** dock settings drawer beside map on large screens ([f47bb60](https://github.com/tarkovtracker-org/TarkovTracker/commit/f47bb600875e3fce5bcc61f39d1fb6fae54d43e4))
* enable API tokens feature and configure gateway ([655da56](https://github.com/tarkovtracker-org/TarkovTracker/commit/655da56bdc0c33fac9d007a56fc7520fb55270e5))
* Enable real-time team data synchronization and add a new team creation UI update error message. ([939975d](https://github.com/tarkovtracker-org/TarkovTracker/commit/939975d0acdd9e5a4821ee7a9daed0c3285813f1))
* enable smart placement for api-gateway worker ([07913ed](https://github.com/tarkovtracker-org/TarkovTracker/commit/07913ed04a2dc7768eafa8ce07ab8301b6b666d7))
* **hideout:** enforce prereq cascades with confirmation ([beb41d4](https://github.com/tarkovtracker-org/TarkovTracker/commit/beb41d409982fbcd115b723bbfc4575be27a7869))
* **utils:** enhance async, objectPath, and mapCoordinates utilities ([1b4e633](https://github.com/tarkovtracker-org/TarkovTracker/commit/1b4e633a7b053c00d72591e21ad696236b71d331))
* **ui:** enhance dashboard cards ([51aac13](https://github.com/tarkovtracker-org/TarkovTracker/commit/51aac138f1b52e5828d8d4398777d788160dd7ac))
* enhance data migration functionality with improved state management and API token handling ([336a2f8](https://github.com/tarkovtracker-org/TarkovTracker/commit/336a2f81db6cd886538284af05c1ee31cb19302e))
* Enhance hideout item requirements with Found in Raid status and attributes ([649e729](https://github.com/tarkovtracker-org/TarkovTracker/commit/649e72909a996f75eaf14d1835e5099cda8bdc92))
* enhance localization and user preferences ([940784e](https://github.com/tarkovtracker-org/TarkovTracker/commit/940784ea1eee2924882a93d66c22822a500c81ca))
* **maps:** enhance map composables and add sync script ([ed7b8b0](https://github.com/tarkovtracker-org/TarkovTracker/commit/ed7b8b0cc33a0093affd405c86444c70aea5b8d1))
* enhance modal layout with improved scrolling and responsive design ([7604791](https://github.com/tarkovtracker-org/TarkovTracker/commit/760479101c6e897d1a299480256d5b8f8f3c63ab))
* **ui:** enhance needed items filtering and display ([f324319](https://github.com/tarkovtracker-org/TarkovTracker/commit/f324319dc2e5359761e05d639f119b414da1fc22))
* enhance needed items kappa filtering and indicators ([9ee5d6f](https://github.com/tarkovtracker-org/TarkovTracker/commit/9ee5d6f1004a58d5487214a57d452c9e08cd9131))
* **ui:** enhance needed items view ([38a187e](https://github.com/tarkovtracker-org/TarkovTracker/commit/38a187e632f4fed54f85f532d4c1a69168a17e64))
* enhance NeededItemsFilterBar with search focus handling and filter bar interactions ([a16ebbf](https://github.com/tarkovtracker-org/TarkovTracker/commit/a16ebbfecc9d05a1e95f01d3354bf8fbf19543ff))
* enhance objective type inference in overlay utility ([ae8fcbf](https://github.com/tarkovtracker-org/TarkovTracker/commit/ae8fcbf166703bf1265f16edc2ca1d6c13bc9776))
* **sync:** enhance Supabase sync with error handling and fallback logic ([e7f080d](https://github.com/tarkovtracker-org/TarkovTracker/commit/e7f080d8ff66c87fea2d6183ffa8c213ddbb8a95))
* enhance task and tooltip interactions with pinned tasks ([92a43f7](https://github.com/tarkovtracker-org/TarkovTracker/commit/92a43f787736ec4a11d7bf01e8c75802d581ea0d))
* **progress:** enhance task completion handling and update OpenAPI spec ([602fbdc](https://github.com/tarkovtracker-org/TarkovTracker/commit/602fbdced7b1c49a78dae26f45322f60ca77b3fb))
* **tasks:** enhance task completion logic and add tests for alternative task handling ([b930e58](https://github.com/tarkovtracker-org/TarkovTracker/commit/b930e5889211847b2ab05b77f1de114f812fca9b))
* enhance task filtering and UI components with improved imports and localization ([20c8c30](https://github.com/tarkovtracker-org/TarkovTracker/commit/20c8c301b9464aa8eb50ac425b1a079f0fd5f7ba))
* enhance TaskCardHeader with dynamic linking and improved tooltips ([381d52e](https://github.com/tarkovtracker-org/TarkovTracker/commit/381d52eba524ea92be2145fd4e0109040155dfa2))
* Enhance team collaboration features and improve code quality ([19f1c0e](https://github.com/tarkovtracker-org/TarkovTracker/commit/19f1c0e5367a6aa98f96b6e28b11e9cf5cc142fe))
* Enhance team management with join code and owner_id support, and synchronize user's team status in `user_system`. ([43949f0](https://github.com/tarkovtracker-org/TarkovTracker/commit/43949f06c9477d88b896c075c4af90846875231e))
* Enhance team member card with owner badge and improve team invite link management with show/hide and copy functionality. ([2e0ddfc](https://github.com/tarkovtracker-org/TarkovTracker/commit/2e0ddfc6f25288865c1bd56be74be44fa7a02061))
* **team:** enhance team store and options ([5779143](https://github.com/tarkovtracker-org/TarkovTracker/commit/57791431dd0f85572aac8bafcb53efb6489d044e))
* enhance tooltip functionality and internationalization support ([9cb587d](https://github.com/tarkovtracker-org/TarkovTracker/commit/9cb587dae30f072d15a436776f5a9649b33f65bb))
* enhance UI components and improve localization ([4a97e24](https://github.com/tarkovtracker-org/TarkovTracker/commit/4a97e24d2ee8a364dc32ef1d3985a2d17691f31f))
* enhance UI components with extract badge styles and improve item interaction text ([1e55312](https://github.com/tarkovtracker-org/TarkovTracker/commit/1e553120f7538c3a7196e1f464ad4a76aae6260d))
* enhance UI components with improved styling and highlight features for better user experience ([a1592d9](https://github.com/tarkovtracker-org/TarkovTracker/commit/a1592d9e55da8257de21383f55dd0d82fb2b889d))
* enhance UI configuration and improve TaskCard visibility; add sorting options in needed items ([ce4af90](https://github.com/tarkovtracker-org/TarkovTracker/commit/ce4af90f59259335964f9101281a7555d9ea1b22))
* enhance useInfiniteScroll with improved stickToBottom functionality and auto-load cycle management ([f38bda4](https://github.com/tarkovtracker-org/TarkovTracker/commit/f38bda46f030160fe3a2951da4ad3794cf5ff925))
* enhance user display name handling and update API routes to v2 ([992b27e](https://github.com/tarkovtracker-org/TarkovTracker/commit/992b27e754536ccb06a695ec2b6b30c581caf555))
* **i18n:** expand localizations for new features and improve consistency ([a334364](https://github.com/tarkovtracker-org/TarkovTracker/commit/a3343640c736e01d3eb0437c0e20534fd37ccd38))
* expand needed items filters and craft indicators ([86155ac](https://github.com/tarkovtracker-org/TarkovTracker/commit/86155ac6f0e828dcfd48801df80063cd565f66c9))
* expand task metadata pipeline and progress repair ([0262f87](https://github.com/tarkovtracker-org/TarkovTracker/commit/0262f870e004217e5a404252fe321006748ad4c1))
* filter tasks by edition ([e7e9c6a](https://github.com/tarkovtracker-org/TarkovTracker/commit/e7e9c6a1c143a9f40a3d0b9e53b5e155b570b34d))
* fix various minor layout issues, improve task/ objective highlight when jumping to task from map, link find objective on map to find and hand over objective in the task card ([df7e296](https://github.com/tarkovtracker-org/TarkovTracker/commit/df7e29659270115f42326aa8a430527fa744068e))
* **tasks:** group global tasks in map view section ([076951a](https://github.com/tarkovtracker-org/TarkovTracker/commit/076951a811065d1377c745a482d17830dd54f813))
* **api:** harden cache and protection config ([411d6ff](https://github.com/tarkovtracker-org/TarkovTracker/commit/411d6ff67994390731f784fc944ff21c1a26e13a))
* harden map layer reload cancellation and sync pending updates ([4e9ee53](https://github.com/tarkovtracker-org/TarkovTracker/commit/4e9ee53b025ef26009a5831fffabe60fe6a01c01))
* **tasks:** hide map-complete tasks and add visibility toggle ([#116](https://github.com/tarkovtracker-org/TarkovTracker/issues/116)) ([c40b1ee](https://github.com/tarkovtracker-org/TarkovTracker/commit/c40b1ee2d2548c1984ff306bfdb22f9929f8d468))
* Implement a centralized logging utility and add a codebase review document. ([f042ccb](https://github.com/tarkovtracker-org/TarkovTracker/commit/f042ccb307526ec04e6acf81792f644adbffd014))
* **api:** implement API task update handling and metadata tracking ([311f25a](https://github.com/tarkovtracker-org/TarkovTracker/commit/311f25ad9f2d9e99d0453e12bd2e61742184bdbd))
* Implement API token management and refine team RLS policies ([619c42c](https://github.com/tarkovtracker-org/TarkovTracker/commit/619c42c66c8bac524f873650802e3f0db0b1cb0e))
* implement comprehensive GitHub workflow system ([61ed8b1](https://github.com/tarkovtracker-org/TarkovTracker/commit/61ed8b10904dca0c2898db82d8737dce2689e7d0))
* implement critical cache check to skip loading screen ([79161da](https://github.com/tarkovtracker-org/TarkovTracker/commit/79161da25392c66533293675908e1549cc05720d))
* implement item distribution logic and enhance UI components for better user experience ([0a9df8c](https://github.com/tarkovtracker-org/TarkovTracker/commit/0a9df8c7db7e79b70b0dd630163dcb1a7f27583b))
* Implement multi-layer caching for Tarkov API data using IndexedDB ([f0e3ca7](https://github.com/tarkovtracker-org/TarkovTracker/commit/f0e3ca7af6e22cc1b4b585126c7dcb294e068162))
* **tasks:** implement notification auto-close and close button functionality ([a3840b4](https://github.com/tarkovtracker-org/TarkovTracker/commit/a3840b4c68541850995227ad7c58f498309cffe9))
* implement prototype pollution prevention in objectPath utility ([af647ab](https://github.com/tarkovtracker-org/TarkovTracker/commit/af647ab68f9550af1109113044d2632b21a08da1))
* implement skill level input and validation in useSkillCalculation ([239736f](https://github.com/tarkovtracker-org/TarkovTracker/commit/239736f811aec119e3c01f7651a0c6edff66f29e))
* Implement Supabase Edge Functions, new UI components, and refactor data fetching and page structure. ([e400b2c](https://github.com/tarkovtracker-org/TarkovTracker/commit/e400b2ce10b038cceb26b01d9a23e90f54879962))
* Implement Supabase-backed user preferences and enhance state synchronization logic ([84e8864](https://github.com/tarkovtracker-org/TarkovTracker/commit/84e88644d0a677ad2602603f952c02a11b27ee91))
* Implement team invite acceptance and member kicking, add skill tracking, and optimize Supabase RLS policies and indexing. ([2425fb9](https://github.com/tarkovtracker-org/TarkovTracker/commit/2425fb9b82560d769d71ec55b3fbdde7845781a6))
* improve account deletion and update edge functions ([ededf67](https://github.com/tarkovtracker-org/TarkovTracker/commit/ededf672d3745a389dae4edef61753aff53f02da))
* **app:** improve changelog feed ([af68632](https://github.com/tarkovtracker-org/TarkovTracker/commit/af68632282b58cd7fd6ab089f71a7c73e4d5c4a1))
* **ui:** improve component accessibility, type safety, and UX ([0e7d205](https://github.com/tarkovtracker-org/TarkovTracker/commit/0e7d20506a44c99b664990a3525d9d1eaddf41f1))
* **ui:** improve dashboard components ([6f092de](https://github.com/tarkovtracker-org/TarkovTracker/commit/6f092ded16b8524933e5832ddc67fcf7e5cd6054))
* **hideout:** improve filtering and add prereq modal composable ([c4bda84](https://github.com/tarkovtracker-org/TarkovTracker/commit/c4bda84a95860e8adf177ceed36bc9df2c5bc168))
* improve HideoutCard UI by removing unnecessary elements and enhancing styles ([5543cd9](https://github.com/tarkovtracker-org/TarkovTracker/commit/5543cd97eee03d777855c826914408ad60e70a5b))
* **app:** improve map floor logic, fix race conditions, and localize settings ([9cb0ff3](https://github.com/tarkovtracker-org/TarkovTracker/commit/9cb0ff35c0ea9a11353b8d2a2a1d179b0d4cf8aa))
* improve mobile responsiveness for app bar and navigation drawer ([e35de59](https://github.com/tarkovtracker-org/TarkovTracker/commit/e35de592d0496c723525133cad0d803ad8fea9c1))
* **api:** improve server caching and API protection ([eb6cb1f](https://github.com/tarkovtracker-org/TarkovTracker/commit/eb6cb1f777d3aebb26cdc8d0b28d9be1c286bbb5))
* improve task card UI and objective grouping logic ([4288d70](https://github.com/tarkovtracker-org/TarkovTracker/commit/4288d70d32e4e15c022941ba035197da7a6a57f0))
* improve task objective counts and accessibility ([3db964f](https://github.com/tarkovtracker-org/TarkovTracker/commit/3db964f35e7f8447476e473e5bacf4eb9f3590b7))
* **neededitems:** improve type safety and add team item filtering ([5da019b](https://github.com/tarkovtracker-org/TarkovTracker/commit/5da019b029501d3c329c5d164e6eed6e61da7fe7))
* improve UI components and task display ([bfe5a68](https://github.com/tarkovtracker-org/TarkovTracker/commit/bfe5a6858b1b65f0d2da1d8eb6c9fca478ac5f38))
* initialize Nuxt project with essential files and configurations ([5f33e78](https://github.com/tarkovtracker-org/TarkovTracker/commit/5f33e78f0853cb244d0abf526624da456d39c2fd))
* **oauth:** integrate Supabase for OAuth handling and remove legacy API endpoints ([ec42bfc](https://github.com/tarkovtracker-org/TarkovTracker/commit/ec42bfc5d30ead678172c67bce7f30fbbcfb6b7f))
* introduce ObjectiveRequiredEquipment component and enhance UI with updated color themes ([ca446bd](https://github.com/tarkovtracker-org/TarkovTracker/commit/ca446bd51d2b63e6d930a85df4471cd19be4dfee))
* **app:** localize loading screen, add global tasks section, and clean up stale locale keys ([6bc1975](https://github.com/tarkovtracker-org/TarkovTracker/commit/6bc197561158a94a186a5ade070d63570a1c62cf))
* localize reset confirmations ([fb4f62b](https://github.com/tarkovtracker-org/TarkovTracker/commit/fb4f62b6900e15b3cb03ddf73b354fe8830e6d40))
* make game mode switching asynchronous and refresh all data ([87cde9d](https://github.com/tarkovtracker-org/TarkovTracker/commit/87cde9dbbd8151c546f03d73d80bd8eb42a47e22))
* map view tooltip enhancements ([4e08977](https://github.com/tarkovtracker-org/TarkovTracker/commit/4e089773fef68832c13253183391c4d7e14e36a6))
* mask sensitive account data by default in settings ([566f3f8](https://github.com/tarkovtracker-org/TarkovTracker/commit/566f3f8e48839d0c7a7dbe8f425d0bff45352430))
* **team:** modernize team page UI and fix team data bugs ([6f2c557](https://github.com/tarkovtracker-org/TarkovTracker/commit/6f2c557bacec0031c6220cfaacc168e9a9071694))
* **maps:** move reset view button into native Leaflet zoom control ([7d2e1e0](https://github.com/tarkovtracker-org/TarkovTracker/commit/7d2e1e00fed414d34bf9f9ec37d83c722315103c))
* Normalize team gateway paths to accept trailing slashes and update documentation. ([612f24d](https://github.com/tarkovtracker-org/TarkovTracker/commit/612f24d46ab5051dfb4f511fb604e05472325b6d))
* **ui:** polish components and improve accessibility ([ed7e0c6](https://github.com/tarkovtracker-org/TarkovTracker/commit/ed7e0c688c5af605c68c20e57e34037fb7372f81))
* **settings:** polish settings cards ([b692dba](https://github.com/tarkovtracker-org/TarkovTracker/commit/b692dba498f6c1912e729a44da94e37a02c0c3ec))
* **ui:** polish shell components and drawer layouts ([6568e9d](https://github.com/tarkovtracker-org/TarkovTracker/commit/6568e9d185e5f3f501d8385feabce9784564a013))
* reduce Supabase egress usage ([06ef088](https://github.com/tarkovtracker-org/TarkovTracker/commit/06ef0887afa04d032863d3c07624fe2dfa3176c3))
* Refactor API caching with `useEdgeCache`, introduce `GameItem` component, and enhance team management. ([2e9e804](https://github.com/tarkovtracker-org/TarkovTracker/commit/2e9e8040e50919ffcc1ab138c9ae2aaf2cffd17b))
* refactor NeededItemsFilterBar layout for improved filter and view controls ([eb1d66f](https://github.com/tarkovtracker-org/TarkovTracker/commit/eb1d66f7b3b29d491850bcce03e5202901e4d453))
* **tasks:** refactor task page and extract composables ([e9368a8](https://github.com/tarkovtracker-org/TarkovTracker/commit/e9368a88adc178fc2e6d6f05ca2bd9ef7dde63ee))
* **shell:** refine app shell interactions ([3af8069](https://github.com/tarkovtracker-org/TarkovTracker/commit/3af8069342a2a319f9f2eae548a95bd2cf39ff9a))
* **app:** refine auth flow ([961004e](https://github.com/tarkovtracker-org/TarkovTracker/commit/961004e3ff00afc49f2d026e844ef76be96829f0))
* refine credits page ([88d9660](https://github.com/tarkovtracker-org/TarkovTracker/commit/88d9660dbaf288b4c95d34238f6cf5f2ac724e7c))
* **tasks:** refine filters and cards ([1392b16](https://github.com/tarkovtracker-org/TarkovTracker/commit/1392b160cb6d8b654d59c53085a707a55d017645))
* **ui:** refresh tracker feature surfaces ([b997ca0](https://github.com/tarkovtracker-org/TarkovTracker/commit/b997ca0754c77c14e5164c9eebf41a5ef5b2a017))
* remove api gateway kv usage ([a9838dd](https://github.com/tarkovtracker-org/TarkovTracker/commit/a9838dd6d34e52ba1f8b81031d88fd3b767d619b))
* **map:** shift+scroll zoom, ctrl+scroll floor cycling ([#49](https://github.com/tarkovtracker-org/TarkovTracker/issues/49)) ([49f94dc](https://github.com/tarkovtracker-org/TarkovTracker/commit/49f94dc2cd6581999a8377a4b2067c1d2124a5c4))
* **map:** show extract names on map markers ([#110](https://github.com/tarkovtracker-org/TarkovTracker/issues/110)) ([719672d](https://github.com/tarkovtracker-org/TarkovTracker/commit/719672d89a52f7c29e02fd1a2ff14f7e9de16dd4))
* show global tasks in map view ([#113](https://github.com/tarkovtracker-org/TarkovTracker/issues/113)) ([b72c039](https://github.com/tarkovtracker-org/TarkovTracker/commit/b72c03942c0dcd0dc2b1399837df4f5201645586))
* **tasks:** show requirement statuses and blocked reasons on task cards ([3656c94](https://github.com/tarkovtracker-org/TarkovTracker/commit/3656c94bf49545aabe7223ea395ac27a9326f2b9))
* simplify hover effects and improve cursor styles for single-item cards ([4f8c586](https://github.com/tarkovtracker-org/TarkovTracker/commit/4f8c58684b47138a81fc924e57a3b0dd72576754))
* surface needed-by and optimize task lookups ([3a3a8ba](https://github.com/tarkovtracker-org/TarkovTracker/commit/3a3a8ba5339e2db38d9017b47bcc0eaa7bdddfe1))
* **i18n:** sync German translations with English locale ([a27b6e5](https://github.com/tarkovtracker-org/TarkovTracker/commit/a27b6e56d998b7344f2c96f3f692334ca4cf976c))
* **ui:** tighten task traders and needed-items scrolling ([1b6988f](https://github.com/tarkovtracker-org/TarkovTracker/commit/1b6988f4b280a0474cd49dc2d7fdc3c1803725dd))
* **tasks:** track manual vs automatic task failures ([076c797](https://github.com/tarkovtracker-org/TarkovTracker/commit/076c797f39e766ce177e7515e1729a1b68d470a8))
* UI improvements and component refactoring ([0d47d3e](https://github.com/tarkovtracker-org/TarkovTracker/commit/0d47d3ec322b4528f960a65cbdb703d57570bf30))
* update AppFooter and NavDrawer styles for improved UI ([406968b](https://github.com/tarkovtracker-org/TarkovTracker/commit/406968b2170f9aad606b7e1cd7a703c3b60471bc))
* update background color styles for improved UI aesthetics ([4fd14f9](https://github.com/tarkovtracker-org/TarkovTracker/commit/4fd14f93e47a55376afba3d82fdcd2601244a896))
* **i18n:** update chinese translation ([92eb862](https://github.com/tarkovtracker-org/TarkovTracker/commit/92eb8623e6d88a20b482c0a727208e486a9c178e))
* Update comprehensive analysis document with architecture overview, technology stack, and identified issues ([efb990a](https://github.com/tarkovtracker-org/TarkovTracker/commit/efb990a0378b395d1d7250455c2ff2ae4af3431d))
* update localization strings ([1a1f650](https://github.com/tarkovtracker-org/TarkovTracker/commit/1a1f650dd4008073c897ee2738e6c8b34210ea26))
* **api-gateway:** update OpenAPI validation and configuration, add API_HOST variable ([2b064dc](https://github.com/tarkovtracker-org/TarkovTracker/commit/2b064dc5341f838518e4112b212f3f4e2ce55c8a))
* **ui:** update page layouts and error states ([2324ba4](https://github.com/tarkovtracker-org/TarkovTracker/commit/2324ba41b1a3bcfe1acb1f6efbc1de9ec121c912))
* **settings:** update settings UI and skills card ([8721a7e](https://github.com/tarkovtracker-org/TarkovTracker/commit/8721a7eff2834e8c75929b899128afb6e2feca47))
* Update Supabase client imports and enhance token management functions ([3344590](https://github.com/tarkovtracker-org/TarkovTracker/commit/33445908a671bc4e191595fc84d827464fec125b))
* **i18n:** update translations for all locales ([55e37bb](https://github.com/tarkovtracker-org/TarkovTracker/commit/55e37bbf05d85a00ba1b0f6e8d54017f9b8fb2a6))
* **i18n:** update welcome message to include user display name across multiple languages ([214e9fe](https://github.com/tarkovtracker-org/TarkovTracker/commit/214e9fe96956d226c8cb1f3ebe72107a02bf8d11))


### Performance Improvements

* **api:** implement LRU eviction for changelog stats cache ([9310be9](https://github.com/tarkovtracker-org/TarkovTracker/commit/9310be966708abb8132811de8c2a429370c3a481))
* memoize levels and harden dashboard fallback ([da900c9](https://github.com/tarkovtracker-org/TarkovTracker/commit/da900c9ed6d41050448c136fcd99a9b68706a6c6))
* remove graphology from initial client bundle ([9e1975f](https://github.com/tarkovtracker-org/TarkovTracker/commit/9e1975fc2a528615d95bd49484487bd64b1a9289))


### Reverts

* Revert "feat(ci): add CI/CD automation, git hooks, and dev tooling ([#142](https://github.com/tarkovtracker-org/TarkovTracker/issues/142))" ([#154](https://github.com/tarkovtracker-org/TarkovTracker/issues/154)) ([f664655](https://github.com/tarkovtracker-org/TarkovTracker/commit/f66465556ab95617491bb9715ff319154514a117))
* Revert "Revert "feat(ci): add CI/CD automation, git hooks, and dev tooling (#…" ([#155](https://github.com/tarkovtracker-org/TarkovTracker/issues/155)) ([bfa0dbd](https://github.com/tarkovtracker-org/TarkovTracker/commit/bfa0dbdf17680bb496e614654c35af0a4bc4d2b8))
