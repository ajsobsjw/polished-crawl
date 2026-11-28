import { isZh } from './index'

const copy = new Map(Object.entries({
  'Classic Crawl, with a 2.5D perspective and enhanced visual effects.': '经典《石头汤》，加入 2.5D 视角和增强视觉效果。',
  'Main menu': '主菜单', Server: '服务器', Username: '用户名', Password: '密码', Name: '名称',
  'Open system menu': '打开系统菜单', 'System menu': '系统菜单',
  'Tap for the menu': '轻触打开菜单', 'Tap for the level map': '轻触查看本层地图',
  'Enter fullscreen': '进入全屏', 'Fullscreen is unavailable. Tap to retry.': '无法进入全屏，轻触重试。',
  'back to the dungeon, where you left it': '回到地牢，继续游玩', 'do the last thing again': '再执行一次上个指令',
  "crawl's own menu: saving, options, the lot": '打开游戏原有的保存与选项菜单',
  'the manual, and what every key does': '查看游戏手册与按键说明', 'talk to whoever is watching': '与观战玩家聊天',
  'what each button does, and how to change it': '查看或修改手柄按键', 'Dungeon, controls and HUD options': '设置地牢画面、操作和游戏面板',
  'the game keeps; come back to it whenever': '保存进度，以后可以继续游玩', 'back to the list of games being played': '返回观战列表',
  'back to the front door': '返回首页', 'Review and manage · character, skills and spells': '查看和管理角色、技能及法术',
  'Settings, help and exit': '设置、帮助与退出',
  'what you are training, and how fast': '查看训练中的技能和训练速度', 'what is on you right now': '查看当前角色状态',
  'what you resist, and what you are wearing': '查看抗性与当前装备', 'learn a spell out of a book you carry': '学习携带的法术书中的法术',
  'the spells you know, and what they cost': '查看已学法术及其消耗', 'your god, and what they ask of you': '查看所信奉的神祇及其要求',
  'what the dungeon has made of you': '查看当前的变异', 'call out, or tell your allies what to do': '大喊或向盟友发出指令',
  'everything the game has told you': '回看游戏消息', 'move an item to a letter you will remember': '为物品更换字母快捷键',
  'what you have identified, and what to pick up': '查看已鉴定物品并调整自动拾取', 'the runes you are carrying out': '查看携带的符文',
  'what you have found, and what you have spent': '查看获得与花费的金币',
  'Inventory categories': '背包分类', Gear: '装备', Potions: '药水', Scrolls: '卷轴', Evocables: '可发动道具',
  Actions: '动作分类', Spells: '法术', Abilities: '能力', Quiver: '预备动作',
  '(Left/Right to switch category)': '（← / → 切换分类）',
  '(Left/Right/Tab to switch category)': '（← / → / Tab 切换分类）',
  'Log in': '登录', 'Log out': '退出登录', Register: '注册', 'Forgot password': '忘记密码', Accounts: '账号',
  'About & credits': '关于与致谢', 'What’s new': '更新内容', Play: '开始游戏', Watch: '观战',
  'Play Offline': '离线游玩', 'Back to online play': '返回联机模式', Settings: '设置', Quit: '退出',
  'Offline play': '离线游玩', 'More versions & modes': '更多版本与模式',
  'Log in to play.': '请登录后游玩。', 'Logging in…': '正在登录…',
  'Loading game versions…': '正在加载游戏版本…', 'No games offered by this server.': '此服务器未提供游戏。',
  'They are kept on this device.': '设置保存在此设备上。', 'Back to where you were.': '返回上一页。',
  'Back to the settings.': '返回设置。', 'Back to the front.': '返回首页。',
  Repeat: '再次输入', Email: '邮箱', 'a new account': '新账号', 'new': '新内容',
  'Install Stable': '安装稳定版', 'Install Trunk': '安装开发版', 'Update Stable': '更新稳定版', 'Update Trunk': '更新开发版',
  'Repair Stable': '修复稳定版', 'Repair Trunk': '修复开发版', 'Ready offline': '离线已就绪',
  'Installation needs repair': '需要修复安装', 'Checking availability…': '正在检查版本…',
  'Log in to play': '登录后游玩', 'Connecting…': '正在连接…', 'Reconnecting…': '正在重连…', Disconnected: '已断开连接',
  'Loading…': '正在加载…', 'Loading games…': '正在加载游戏…', 'no connection': '无网络连接',
  '(edit rc)': '（编辑配置）', 'Edit rc': '编辑配置', 'rc file': 'RC 配置文件', '(copy)': '（复制）',
  '(copied)': '（已复制）', '(try again)': '（重试）', '(revert)': '（恢复原值）', '(options guide)': '（配置指南）',
  Back: '返回', Close: '关闭', Yes: '是', No: '否', Save: '保存', 'Back, without saving?': '不保存并返回？',
  Offline: '离线', Servers: '服务器', Versions: '游戏版本', Morgues: '角色记录', 'High scores': '最高分',
  Switch: '切换', Remove: '移除', Delete: '删除', 'Delete all?': '删除全部？', Add: '添加', Address: '地址',
  'Add an offline account': '添加本地档案', 'Add a server account': '添加服务器账号', 'Add a server': '添加服务器',
  'on this device': '在此设备上', 'in use': '正在使用', 'Open in a new tab': '在新标签页中打开',
  View: '画面', Combat: '战斗', Audio: '声音', Controls: '操作', Interface: '界面',
  'Dungeon tilt, zoom, animation and movement.': '地牢视角、缩放、动画与移动效果。',
  'Body impact, blood and material bursts.': '命中冲击、血迹与碎屑效果。',
  'Sound effects, volume and sound packs kept on this device.': '音效、音量与本机音效包。',
  'What the keys, the d-pad and the sticks do.': '键盘、方向键和摇杆的操作方式。',
  'What the HUD shows around the view, and how big it is.': '调整游戏界面显示的内容与大小。',
  On: '开', Off: '关', Auto: '自动', Default: '默认', Description: '说明', Status: '状态', Quote: '引文',
  'The Walking Grove': '行走的树丛', Tilt: '倾角', Zoom: '缩放',
  'What’s new (unread)': '更新内容（未读）', 'Switch or manage accounts': '切换或管理账号',
  'Open the server’s own account recovery page': '打开服务器的账号找回页面',
  'Choose scene': '选择场景', 'Choose scene or shuffle all': '选择场景或随机播放',
  'Dungeon replay': '地牢回放', 'Shuffle all': '随机播放', 'Retry replay': '重试播放',
  'Previous scene': '上一个场景', 'Next scene': '下一个场景',
  Overview: '概览', Powers: '神力', Wrath: '神怒', Extra: '其他',
  Title: '称号', Favour: '神恩', 'Granted powers': '赐予的神力', '(Cost)': '（消耗）',
  'Join religion': '信奉此神', 'Menu controls': '菜单操作', 'Reset to defaults': '恢复默认设置',
  'Spellbook': '法术书', 'More spells': '更多法术',
  wield: '持握', unwield: '放下武器', wear: '穿上', 'put on': '戴上', 'take off': '脱下', remove: '取下',
  drop: '丢下', quaff: '饮用', read: '阅读', evoke: '发动', quiver: '备弹', fire: '发射',
  inscribe: '题记', adjust: '调整物品快捷键', 'skill target': '设定技能目标', 'memorise this spell': '记忆此法术',
  'Camera & display': '视角与显示', 'Dungeon tilt': '地牢倾角', 'Dungeon zoom': '地牢缩放',
  'Corridor cutaways': '走廊矮墙', 'FPS counter': '帧率计数', 'World animation': '场景动画',
  'Line of sight fade': '视野渐变', 'Idle intensity': '待机动作幅度', 'Foliage sway': '植被摆动', 'Liquid motion': '液面波动',
  Movement: '移动', 'Dungeon movement': '地牢移动', 'Dungeon move duration': '移动动画时长', 'Dungeon move easing': '移动缓动',
  'Move hop height': '移动跳跃高度', 'Move squash': '移动拉伸幅度', 'Move sway': '移动摇摆幅度',
  'Player cues': '角色提示', 'MORE icon': '继续阅读图标', 'Level-up animation': '升级动画',
  'Melee motion': '近战动作', 'Lunge & recoil strength': '突进与后仰幅度', 'Melee motion time': '近战动作时长', 'Impact snap': '受击动作锐度',
  'Hit particles': '命中粒子', 'Hit particle amount': '命中粒子数量', 'Hit spray pattern': '命中喷溅形态', 'Hit spray reach': '命中喷溅范围',
  'Death particles': '死亡粒子', 'Death particle amount': '死亡粒子数量', 'Death spray pattern': '死亡喷溅形态', 'Death spray reach': '死亡喷溅范围',
  'Death debris lifetime': '死亡碎屑持续时间', Shared: '通用', 'Burst variation': '喷溅随机幅度',
  'Sound effects': '音效', 'Master volume': '主音量', 'Effects volume': '音效音量', 'Effect playback': '音效播放模式',
  Hints: '操作提示', 'Layout & scale': '布局与缩放', Layout: '布局', 'UI scale': '界面缩放', HUD: '游戏面板',
  'Action panel': '快捷操作栏', 'Character panel scale': '角色面板缩放', 'Character portrait': '角色立绘', 'Nearby monsters': '附近怪物',
  Minimap: '小地图', 'Minimap size': '小地图尺寸', 'Minimap alignment': '小地图对齐', 'Minimap outer outline': '小地图外框',
  'Minimap background opacity': '小地图背景不透明度', Messages: '消息', 'Message lines': '消息行数',
  Animated: '动画', Instant: '即时', Snappy: '先快后慢', Smooth: '平滑', Linear: '匀速',
  Single: '单路', Layered: '叠加', Adaptive: '自适应', 'Contextual only': '仅情境提示', Reset: '重置',
  'Lower walls in narrow corridors.': '降低狭窄走廊的墙壁高度。',
  'Lower angles show taller walls. Higher angles show more floor.': '倾角越小，所见墙壁越高；倾角越大，所见地面越多。',
  'Zoom in for larger tiles and a closer view of the dungeon.': '放大后，地牢图块会在屏幕上显示得更大。',
  'The size of the HUD, menus and messages.': '调整游戏面板、菜单和消息的大小。',
  'Show frames per second in the dungeon.': '显示地牢画面的实时帧率。',
  'Fade terrain as it enters or leaves sight.': '地形进入或离开视野时渐隐渐显。',
  'Line of sight fade time': '视野渐变时长',
  'Time for terrain to fade as it enters or leaves sight.': '地形进入或离开视野时的渐变时长。',
  'How much creatures breathe, sway, or hover while idle.': '调整生物待机时呼吸、摇晃和悬浮的幅度。',
  'How much trees and plants sway.': '调整树木和植物的摆动幅度。',
  'How strongly water, lava, and bogs ripple.': '调整水面、熔岩和沼泽的波动幅度。',
  'Animate travel with creature-specific hops, slithers and glides.': '根据生物种类播放跳跃、蜿蜒爬行或滑翔动画。',
  'Time per move. Shorter values make travel feel snappier.': '单次移动动画的时长。数值越小，移动越利落。',
  'Snappy starts fast. Smooth eases in and out. Linear keeps a constant speed.': '先快后慢：起步快；平滑：平缓起停；匀速：速度不变。',
  'Height of steps and hops. Flying creatures keep their hover.': '调整步伐和跳跃的高度，不影响飞行生物的悬浮。',
  'How much creatures squash and stretch as they move.': '调整生物移动时压缩与拉伸的幅度。',
  'How much creatures sway or lean as they move.': '调整生物移动时摇摆或倾斜的幅度。',
  'Show an exclamation mark above your character when the message log waits for confirmation.': '消息等待确认时，在角色头顶显示感叹号。',
  'Play an overhead celebration when your character gains an experience level.': '角色提升经验等级时，在头顶播放庆祝动画。',
  'How much the attacker lunges and the target flinches.': '调整攻击者的突进幅度和目标的受击后仰幅度。',
  'Time for the full lunge and recovery. Shorter feels faster.': '突进和复位所需的时长，数值越小动作越快。',
  'How sharply the target reacts. At 0% it eases in. At 100% it snaps into place and holds briefly.': '调整受击反应的突兀程度。0% 时平缓过渡，100% 时立即到位并短暂停留。',
  'How much blood, debris, or elemental spray a hit produces.': '调整命中产生的血迹、碎屑或元素飞溅量。',
  'How far particles travel from a hit.': '调整命中粒子的飞溅距离。',
  'How much debris and floor splatter a kill produces.': '调整击杀产生的碎屑和地面飞溅量。',
  'How far particles travel from a defeated creature.': '调整生物死亡时粒子的飞溅距离。',
  'At 3 s each death effect uses its original lifetime. At 6 s all death debris lasts twice as long.': '设为 3 秒时使用各效果的原始时长，设为 6 秒时碎屑保留时间加倍。',
  'How much particle count, size, speed, and spread vary. Above 100%, extreme bursts become more common.': '调整粒子数量、大小、速度与扩散范围的随机幅度。高于 100% 时，更容易出现夸张的喷溅。',
  'Replay tips': '重新显示操作提示', 'Tips reset': '操作提示已重置', 'Gamepad controls': '手柄操作',
  'Backspace resets the selected setting.': '按退格键重置所选设置。', 'Y resets the selected setting.': '按 Y 重置所选设置。',
  '[<] [>] change a setting  [Esc] back': '[<] [>] 调整设置  [Esc] 返回',
  'Forward sprays away from the attacker. All around is 360°.': '向前表示朝远离攻击者的方向喷溅，环绕则覆盖 360°。',
  'Pack details': '音效包详情', 'Download / refresh OSP': '下载或更新 OSP', 'Import OSP ZIP': '导入 OSP 压缩包',
  'Download CNC Open Sound Pack or import an OSP ZIP.': '请下载 CNC 开放音效包，或导入 OSP 压缩包。',
  'Loading sound pack…': '正在加载音效包……',
  'Sound loading cancelled. Download or import a pack to try again.': '已取消加载。请下载或导入音效包重试。',
  'Sound loading timed out; try again': '音效包加载超时，请重试。',
  'OSP download timed out. Try again or import the ZIP.': 'OSP 下载超时。请重试或导入压缩包。',
  'Could not download OSP. Check your connection or import the ZIP.': '无法下载 OSP。请检查网络连接，或导入压缩包。',
  'OSP download was incomplete. Try again or import the ZIP.': 'OSP 下载不完整。请重试或导入压缩包。',
  'Cached sound pack is damaged; download or import it again': '缓存的音效包已损坏，请重新下载或导入。',
  'Sound pack removed from this device.': '已从此设备移除音效包。',
  'Enable sound effects first.': '请先启用音效。',
  'Load a sound pack first.': '请先加载音效包。',
  'Audio unavailable': '音效暂不可用。',
  'Test sound': '试听音效', 'Remove cached pack': '移除本地音效包', 'Go fullscreen': '进入全屏',
  'Download roughly 45 MB from CNC. Reads only the base init.txt and saves the pack on this device.': '从 CNC 下载约 45 MB。只读取基础 init.txt，并将音效包保存在本机。',
  'Choose a local sound pack with init.txt at the ZIP root. Replaces the selected pack.': '选择 ZIP 根目录包含 init.txt 的本地音效包。导入后会替换当前音效包。',
  'Play the selected pack’s hit sound. Enable sound effects first. With a controller, a tap or keyboard press may be needed to unlock audio.': '试听所选音效包的命中音效。请先启用音效；使用手柄时可能需要轻触屏幕或按键盘键来启用播放。',
  'Stop playback and remove the selected pack from this device.': '停止播放并从本机移除所选音效包。',
  'Hide the system bars. If using a controller, you may need to tap this row on the screen.': '隐藏系统栏。使用手柄时可能需要轻触此项。',
  'Fullscreen could not start. Tap Go fullscreen on the screen or press its letter on a keyboard to try again.': '无法进入全屏。请轻触「进入全屏」，或按对应字母键重试。',
  Forward: '向前', 'All around': '环绕', Medium: '中', Small: '小', Large: '大', Center: '居中', Left: '左侧', Right: '右侧',
  'Enable sounds for confirmed game messages. Download OSP or import a pack below. Audio pauses in background tabs.': '根据已确认的游戏消息播放音效。可在下方下载 OSP 或导入音效包；切换到后台标签页时暂停播放。',
  'Overall audio volume. Zero mutes playback.': '调整整体音量，设为零即静音。',
  'Sound effect volume, relative to master volume.': '相对于主音量的音效音量。',
  'Single replaces the previous effect; Layered allows up to eight simultaneous effects.': '单路模式会替换上一条音效；叠加模式最多同时播放八条音效。',
  'Gamepad prompts in the corner of the view for what is in front of you. Adaptive also teaches the controls until used, across all runs, on a gamepad or a touch screen. Contextual only skips the teaching. Off hides gameplay hints; menu and targeting controls remain.': '在画面角落显示当前情境的手柄操作。自适应模式还会教授未使用过的手柄和触屏操作，学习进度跨存档保留。仅情境提示会跳过教学。关闭后隐藏游玩提示，但保留菜单与瞄准操作。',
  'Choose a layout from the current input device, screen and viewport.': '根据当前输入设备、屏幕与窗口大小自动选择布局。',
  'Show the shortcut panel with the game menu, wands and other usable items.': '显示包含游戏菜单、魔杖及其他可用物品的快捷操作栏。',
  'Shrink the corner stats panel, including its bars and portrait.': '缩小角落的角色状态面板，包括状态条和立绘。',
  'Show your character sprite beside the stats in the corner.': '在角落的状态数据旁显示角色图像。',
  'Show nearby monsters. Click or tap a portrait to inspect it.': '显示附近怪物。点击或轻触头像可查看详情。',
  'Show the explored level during play. Tap the minimap to open the full level map.': '游玩时显示当前楼层已探索区域。轻触小地图可打开完整楼层地图。',
  'Resize the overview. Every size shows the whole explored level.': '调整小地图大小。任何尺寸都显示整个已探索楼层。',
  'Align the minimap in desktop and touch landscape layouts. Touch portrait keeps it at the left edge.': '调整桌面和横屏触控布局中的小地图位置。竖屏触控时固定在左边缘。',
  'Draw a border around the minimap. The viewport frame always marks the visible dungeon.': '在小地图外绘制边框。视野框始终标出当前可见的地牢范围。',
  'Adjust the shading behind the minimap. Terrain and markers stay visible at every setting.': '调整小地图的底色不透明度，不影响地形和标记的显示。',
  'Choose the message log length. Auto uses 4 lines for phone layouts and the server setting (msg_webtiles_height) elsewhere. Short and touch layouts can fit fewer lines.': '调整消息记录行数。自动模式在手机上使用 4 行，其他设备采用服务器设置（msg_webtiles_height）。窗口较矮或使用触控布局时，实际可显示的行数可能更少。',
}))

export function audioStatusText(source: string): string {
  if (!isZh()) return source
  const progress = /^Downloading OSP… ([\d.]+) MB$/.exec(source)
  if (progress) return `正在下载 OSP……已下载 ${progress[1]} MB`
  const ready = /^(\d+) sound rules ready(?:; (\d+) invalid or missing rules skipped)?\.( Cache unavailable; this pack will need loading again next visit\.)?$/.exec(source)
  if (ready) return `已加载 ${ready[1]} 条音效规则${ready[2] ? `，已跳过 ${ready[2]} 条无效或缺失的规则` : ''}。${ready[3] ? '无法缓存音效包，下次访问时需要重新加载。' : ''}`
  const failed = /^OSP download failed \((\d+)\)$/.exec(source)
  if (failed) return `OSP 下载失败（HTTP ${failed[1]}）。请重试或导入压缩包。`
  return shellText(source)
}

export function shellText(source: string): string {
  if (!isZh()) return source
  const direct = copy.get(source)
  if (direct) return direct
  const progress = /^Downloading (\d+)%$/.exec(source)
  if (progress) return `正在下载 ${progress[1]}%`
  const count = /^(\d+) playing$/.exec(source)
  if (count) return `${count[1]} 人正在游玩`
  const games = /^(\d+) games in progress$/.exec(source)
  if (games) return `${games[1]} 局游戏进行中`
  const rc = /^Edit rc for (.+)$/.exec(source)
  if (rc) return `编辑 ${rc[1]} 的 RC 配置`
  const lines = /^Auto \((\d+) lines?\)$/.exec(source)
  if (lines) return `自动（${lines[1]} 行）`
  const spread = /^(\d+)% around$/.exec(source)
  if (spread) return `环绕 ${spread[1]}%`
  const ms = /^(\d+) ms$/.exec(source)
  if (ms) return `${ms[1]} 毫秒`
  return copy.get(source.charAt(0).toUpperCase() + source.slice(1)) ?? source
}

/** Translate the app's action prefix, not the server's variant name. */
export function gameChoice(source: string): string {
  if (!isZh()) return source
  return source.replace(/^(Play|Continue) (.+)$/, (_, action: string, name: string) => {
    const version = name === 'DCSS trunk' ? 'DCSS 开发版' : name
    return `${action === 'Play' ? '游玩' : '继续'} ${version}`
  })
}

export function offlineState(channel: 'Stable' | 'Trunk', ready: boolean, version: string): string {
  return `${isZh() ? (channel === 'Stable' ? '稳定版' : '开发版') : channel} · ${shellText(ready ? 'Ready offline' : 'Installation needs repair')} · ${version}`
}

/** The raw action has already been parsed; preserve its printed key. */
export function actionCopy(label: string, key: string | null): string {
  if (!isZh() || !key) return label
  const marker = `(${key})`
  const at = label.indexOf(marker)
  const before = at < 0 ? label : label.slice(0, at)
  const after = at < 0 ? '' : label.slice(at + marker.length)
  const inWord = /^[a-z]$/i.test(key) && (/[a-z]$/i.test(before) || /^[a-z]/i.test(after))
  const verb = (before + (inWord ? key : '') + after).trim().toLowerCase()
  const zh = copy.get(verb)
  return zh ? `${zh} (${key})` : label
}
