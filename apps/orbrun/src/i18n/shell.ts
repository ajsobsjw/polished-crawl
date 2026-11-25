import { isZh } from './index'

const copy = new Map(Object.entries({
  'Classic Crawl, with a 2.5D perspective and enhanced visual effects.': '经典《石头汤》，加入 2.5D 视角和增强视觉效果。',
  'Main menu': '主菜单', Server: '服务器', Username: '用户名', Password: '密码', Name: '名称',
  'Log in': '登录', 'Log out': '退出登录', Register: '注册', 'Forgot password': '忘记密码', Accounts: '账号',
  'About & credits': '关于与致谢', 'What’s new': '更新内容', Play: '开始游戏', Watch: '观战',
  'Play Offline': '离线游玩', 'Back to online play': '返回联机模式', Settings: '设置', Quit: '退出',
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
  wield: '持握', unwield: '放下武器', wear: '穿上', 'put on': '戴上', 'take off': '脱下', remove: '取下',
  drop: '丢下', quaff: '饮用', read: '阅读', evoke: '发动', quiver: '备弹', fire: '发射',
  inscribe: '题记', 'memorise this spell': '记忆此法术',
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
}))

export function shellText(source: string): string {
  if (!isZh()) return source
  const direct = copy.get(source)
  if (direct) return direct
  const progress = /^Downloading (\d+)%$/.exec(source)
  if (progress) return `正在下载 ${progress[1]}%`
  const count = /^(\d+) playing$/.exec(source)
  if (count) return `${count[1]} 人正在游玩`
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
  const verb = label.replace(`(${key})`, key).trim().toLowerCase()
  const zh = copy.get(verb)
  return zh ? `${zh} (${key})` : label
}
