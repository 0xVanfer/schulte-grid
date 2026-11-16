import type { Messages } from './en';

/**
 * 简体中文资源文件。
 *
 * 与 `en.ts` 保持完全一致的键集合——类型 `Messages` 会在编译期保证这一点：
 * 少一个键、多一个键或拼错键名都会直接报错，而不是在运行时悄悄退回英文。
 *
 * 中文习惯
 *  - 标点符号随语言走：括号用全角「（）」，连接符用「·」而不是「·」的英文间距；
 *  - 中文没有单复数之分，`_one` / `_other` 两个键都写，但内容相同，
 *    具体选用哪一个由 `Intl.PluralRules` 决定（中文永远落在 `_other`）；
 *  - 语言名称（English / 中文）写成本族文字，不翻译——见 `LOCALE_META`。
 */
export const zh: Messages = {
  'app.title': 'Schulte Grid Studio',
  'app.tagline': '为孩子随机生成的训练方格——屏幕上玩，或者打印出来练。',

  'common.language': '语言',
  'common.language_current': '语言：{language}',
  'common.of': '/',

  'mode.screen': '屏幕练习',
  'mode.print': '打印 PDF',
  'mode.screen_hint': '直接在浏览器里玩，计时计分。',
  'mode.print_hint': '下载可直接打印的页面，不含标题和多余内容。',

  'setup.heading_screen': '设置一块板',
  'setup.heading_print': '生成一批',
  'setup.step_tier': '选择难度等级',
  'setup.step_variants': '挑选变化项',
  'setup.step_variants_hint': '自由组合——等级会保证组合仍然可玩。',
  'setup.step_grid': '网格尺寸',
  'setup.step_output': '要生成什么',
  'setup.batch_hint': '一批最多 {max} 块。',
  'setup.tier_summary': '{description} · {cells} 个格子 · {targets} 个目标',
  'setup.seed_label_optional': '随机种子（可选）',
  'setup.seed_hint': '留空则每次都是全新随机的一批。设置种子可以复现完全相同的板。',
  'setup.seed_placeholder': '例如 monday-morning',
  'setup.seed_clear': '清除种子',
  'setup.group_print': '打印设置',
  'setup.group_screen': '屏幕练习',
  'setup.order_hint_forward': '从最小的开始找：1、2、3……',
  'setup.order_hint_reverse': '从最大的往下找：n、n−1、n−2……',
  'setup.order_hint_alternating': '先最小、再最大、再次小：1、n、2、n−1……',
  'setup.count': '生成多少块',
  'setup.per_page': '每页板数',
  'setup.per_page_option_one': '{count} 块',
  'setup.per_page_option_other': '{count} 块',
  'setup.per_page_hint': '一张纸放几块；四块的对折一次正好是两张 A5。',
  'setup.start': '开始挑战',
  'setup.new_board': '换一块',
  'setup.new_batch': '换一批',
  'setup.empty': '调整设置后，板面会显示在这里。',
  'setup.summary_one': '{count} 块板 · {tier} · {grid} · {targets} 个目标',
  'setup.summary_other': '{count} 块板 · {tier} · {grid} · {targets} 个目标',

  'tier.starter': '入门',
  'tier.starter_desc': '小网格、纯数字、没有干扰。',
  'tier.beginner': '初级',
  'tier.beginner_desc': '小网格，可以选择减少目标数量。',
  'tier.intermediate': '中级',
  'tier.intermediate_desc': '经典 5×5，可用字母和一点颜色干扰。',
  'tier.advanced': '高级',
  'tier.advanced_desc': '大网格，颜色和大小干扰都较强。',
  'tier.expert': '专家',
  'tier.expert_desc': '密集网格、非方形版面，所有干扰同时出现。',

  'variant.content': '内容',
  'variant.content_numbers': '数字',
  'variant.content_letters': '字母',
  'variant.order': '查找顺序',
  'variant.order_forward': '1 → n',
  'variant.order_reverse': 'n → 1',
  'variant.order_alternating': '大小交替',
  'variant.color': '颜色干扰',
  'variant.color_none': '无',
  'variant.color_mild': '轻微',
  'variant.color_strong': '强烈',
  'variant.size': '大小干扰',
  'variant.size_none': '无',
  'variant.size_mild': '轻微',
  'variant.size_strong': '强烈',
  'variant.layout': '版面形状',
  'variant.layout_rectangular': '方格',
  'variant.layout_circular': '圆形',
  'variant.layout_hexagonal': '蜂窝',
  'variant.density': '格子密度',
  'variant.density_full': '每格都有编号',
  'variant.density_reduced': '部分留空',

  'orientation.label': '页面方向',
  'orientation.portrait': 'A4 纵向',
  'orientation.portrait_hint': '纸张竖长。',
  'orientation.landscape': 'A4 横向',
  'orientation.landscape_hint': '纸张横长。',

  'preview.heading': '预览',
  'preview.board': '第 {index} 块',
  'preview.page': '第 {current} 页，共 {totalCount} 页',
  'preview.print_note': '页面只有方格本身——没有标题，也没有页码。',

  'pdf.download': '下载 PDF',
  'pdf.preparing': '正在生成 PDF…',
  'pdf.filename': 'schulte-grid-{tier}-{grid}.pdf',
  'pdf.error': 'PDF 生成失败，请重试。',

  'play.heading': '按顺序找出来',
  'play.next': '下一个',
  'play.time': '用时',
  'play.progress': '进度',
  'play.mistakes': '错误',
  'play.start_hint': '点第一个格子开始计时。',
  'play.restart': '重新开始',
  'play.exit': '返回设置',
  'play.keyboard_help': '提示：用方向键在格子间移动，回车键选中。',
  'play.wrong_before': '那个是 ',
  'play.wrong_after': '。继续找。',

  'result.heading': '完成！',
  'result.time': '用时',
  'result.mistakes': '错误',
  'result.pace': '平均',
  // 不换行空格：数字和单位必须待在同一行，否则 "7.41" 和 "秒" 会被拆到两行。
  'result.pace_value': '每个目标 {value} 秒',
  'result.best': '本等级最好成绩',
  'result.record': '新的个人纪录！',
  'result.new_board': '换一块',
  'result.next': '下一块',
  'result.done': '这一批已经全部完成。',

  'history.heading': '最近成绩',
  'history.empty': '还没有记录。',
  'history.clear': '清空记录',
  'history.clear_confirm': '删除全部成绩',
  'history.clear_cancel': '取消',
  'history.entry': '{tier} · {grid} · {time}',
  'history.target_one': '个目标',
  'history.target_other': '个目标',

  'a11y.cell': '数值 {value}，第 {position} 个，共 {total} 个',
  'a11y.cell_blank': '空格 {position}，共 {total} 个',
  'a11y.cell_found': '数值 {value}，已经找到',
  'a11y.grid_label': '舒尔特方格，{grid} 网格',
};
