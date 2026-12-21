export const markets = { NMPA: '中国 NMPA', FDA: '美国 FDA', EU: '欧盟 EU' }
export const standardPlatforms = {
  GB: { name: '国家标准', url: 'https://openstd.samr.gov.cn/bzgk/std/index' },
  YY: { name: '行业标准', url: 'https://hbba.sacinfo.org.cn/stdList' },
  DB: { name: '地方标准', url: 'https://dbba.sacinfo.org.cn/stdList' },
  T: { name: '团体标准', url: 'https://www.ttbz.org.cn/standard.html' },
}
export const standardQueries = {
  NMPA: ['GB 9706.1', 'GB/T 42062', 'GB/T 16886.1', 'YY/T 0287'],
  FDA: ['ISO 10993', 'IEC 60601', 'ISO 14971', 'IEC 62304'],
  EU: ['EN ISO 13485', 'EN ISO 14971', 'EN IEC 62304', 'EN ISO 10993'],
  ALL: ['ISO 14971', 'IEC 60601', 'ISO 13485', 'IEC 62304'],
}
export const marketQueries = {
  NMPA: [
    'GB 9706.1',
    'GB/T 42062',
    '医疗器械软件注册审查指导原则',
    '医疗器械临床评价技术指导原则',
    '医疗器械生产质量管理规范',
  ],
  FDA: ['510(k)', '21 CFR', '软件', '临床试验', '召回'],
  EU: ['MDR', 'IVDR', 'MDCG', 'PMCF', 'EUDAMED'],
  ALL: standardQueries.ALL,
}

export const cmdeSearch =
  'https://www.cmde.org.cn/flfg/zdyz/flmlbzh/flmlylqx/index.html'
export const cmdeServices = {
  '分类目录 · 指导原则 · 标准 · 临床路径检索': cmdeSearch,
  体外诊断试剂指导原则分类检索:
    'https://www.cmde.org.cn/flfg/zdyz/flmlbzh/flmltwsy/index.html',
  医疗器械标准目录查询: 'https://app.nidc.org.cn/biaogzx/qxqwk.do',
  审评进度查询: 'https://www.cmde.org.cn/schedule/scheduleSearch_jym.jsp',
  技术审评流程: 'https://www.cmde.org.cn/sqrzc/zxfw/jssplcjt/index.html',
  技术审评咨询: 'https://www.cmde.org.cn/schedule_zx/',
  工作通告: 'https://www.cmde.org.cn/xwdt/shpgzgg/gztg/index.html',
  器审云课堂: 'https://learn.cmde.org.cn/',
  器审中心联系方式: 'https://www.cmde.org.cn/zxjs/gbmzn/bgsh/index.html',
}

export const regulatoryLinks = {
  NMPA: {
    医疗器械专栏: 'https://www.nmpa.gov.cn/ylqx/index.html',
    注册与备案查询:
      'https://www.nmpa.gov.cn/datasearch/home-index.html#category=ylqx',
    国家药监局器审中心: 'https://www.cmde.org.cn/',
    分类界定结果:
      'https://www.nifdc.org.cn/nifdc/search/index.html?keywords=%E5%88%86%E7%B1%BB%E7%95%8C%E5%AE%9A%E7%BB%93%E6%9E%9C%E6%B1%87%E6%80%BB',
    'UDI 数据库': 'https://udi.nmpa.gov.cn/',
    医疗器械标准查询:
      'http://app.nifdc.org.cn/jianybz/jybzTwoGj.do?formAction=listYlqx',
  },
  FDA: {
    医疗器械专栏: 'https://www.fda.gov/medical-devices',
    器械审评指南:
      'https://www.fda.gov/medical-devices/device-advice-comprehensive-regulatory-assistance/guidance-documents-medical-devices-and-radiation-emitting-products',
    指导文件检索:
      'https://www.fda.gov/regulatory-information/search-fda-guidance-documents',
    '21 CFR':
      'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfcfr/cfrsearch.cfm',
    'eCFR 法规库': 'https://www.ecfr.gov/',
    产品分类:
      'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpcd/classification.cfm',
    认可标准:
      'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfStandards/search.cfm',
    '510(k)':
      'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfPMN/pmn.cfm',
    PMA: 'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfPMA/pma.cfm',
    MDSAP:
      'https://www.fda.gov/medical-devices/cdrh-international-affairs/medical-device-single-audit-program-mdsap',
    召回查询:
      'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfRES/res.cfm',
    MAUDE:
      'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfMAUDE/search.CFM',
  },
  EU: {
    医疗器械专栏:
      'https://health.ec.europa.eu/medical-devices-sector/overview_en',
    'EUR-Lex 法规库': 'https://eur-lex.europa.eu/',
    'MDCG 指南':
      'https://health.ec.europa.eu/medical-devices-sector/new-regulations/guidance-mdcg-endorsed-documents-and-other-guidance_en#sec10',
    EUDAMED: 'https://health.ec.europa.eu/medical-devices-eudamed_en',
    医疗器械协调小组:
      'https://health.ec.europa.eu/medical-devices-dialogue-between-interested-parties/medical-device-coordination-group-working-groups_en',
    专家委员会:
      'https://health.ec.europa.eu/medical-devices-expert-panels/overview_en',
    协调标准:
      'https://single-market-economy.ec.europa.eu/single-market/goods/european-standards/harmonised-standards_en',
  },
}

export const standardLinks = {
  NMPA: {
    国家标准: standardPlatforms.GB.url,
    医疗器械标准目录: cmdeServices.医疗器械标准目录查询,
  },
  FDA: { 认可标准: regulatoryLinks.FDA.认可标准 },
  EU: { 协调标准: regulatoryLinks.EU.协调标准 },
}
standardLinks.ALL = { ...standardLinks.NMPA, ...standardLinks.FDA, ...standardLinks.EU }
