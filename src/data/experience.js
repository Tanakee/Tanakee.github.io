// internships, oldest first. Keep product and service names out: say what was built
// with what, and what was learned.
const internships = [
  {
    id: 'rizap',
    company: 'RIZAPテクノロジーズ株式会社',
    period: '2026.07',
    length: '3days',
    summary:
      'アプリ向けAPIをRuby on Railsで設計・実装。2チームでAPI仕様書を交換してから実装に入る進め方で、相手チームの画面にデータが表示されるまでを担当した。仕様書を「相手が実装しやすい粒度」で書く大切さを学んだ。',
    tags: ['Ruby on Rails'],
  },
  {
    id: 'nifty',
    company: 'ニフティ株式会社',
    period: '2026.08',
    length: '5days',
    summary:
      '5人チームのプロダクトオーナーとして、Webアプリを企画から開発まで担当。限られた期間で「価値が出る順」に優先順位をつけてMVPを完成させ、フロントとバックの分業で生まれる認識のズレを、こまめなミニMTGで埋めた。',
    tags: ['Python', 'Flask', 'MySQL', 'Bootstrap', 'Docker', 'スクラム'],
  },
  {
    id: 'fuller',
    company: 'フラー株式会社',
    period: '2026.08.17 – 08.21',
    length: '5days',
    summary:
      'Swift / SwiftUIで、実在するアプリのクローンを開発。開発のほかに、社長によるデザイン講座やテストの考え方の講座もあり、実装・デザイン・品質の面から多角的に学べた。',
    tags: ['Swift', 'SwiftUI'],
  },
  {
    id: 'pepabo',
    company: 'GMOペパボ株式会社',
    period: '2026.09.07 – 09.18',
    length: '2weeks',
    summary:
      'Go / Kubernetes で動く既存サービスの改修に取り組んだ。既存の実装を読み解いて開発プランを立て、検証環境で確かめながら少しずつ実装を進めた。「プランは練り直す前提で立てる」「細かくリリースできる単位を作る」ことを学んだ。',
    tags: ['Go', 'Kubernetes'],
  },
]

export default internships
