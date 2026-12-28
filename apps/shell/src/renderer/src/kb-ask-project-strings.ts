import { createI18n, defineStrings, type Lang, type Params } from '@genoffice/i18n'

/**
 * What the question panel says about its project in the project's own tab: the
 * input hint and the first line. The chat menu and the notice lines bring theirs
 * from @genoffice/ui. `zh` defines the key set.
 */
const zh = {
  askProjectPlaceholder: '就项目“{name}”中的文件提问…',
  askProjectStarsPlaceholder: '就项目“{name}”中的文件和收藏的文件提问…',
  askProjectIntro: '会查找并阅读项目“{name}”文件夹中的文件来回答。',
}

export const kbAskProjectStrings = defineStrings({
  zh,
  en: {
    askProjectPlaceholder: 'Say what to do in the project “{name}”…',
    askProjectStarsPlaceholder:
      'Say what to do in the project “{name}”, with your starred files at hand…',
    askProjectIntro:
      'Answers come from the files in the “{name}” project folder, found and read as needed.',
  },
  ja: {
    askProjectPlaceholder: 'プロジェクト「{name}」のファイルについて質問…',
    askProjectStarsPlaceholder: 'プロジェクト「{name}」のファイルとスター付きファイルについて質問…',
    askProjectIntro: 'プロジェクト「{name}」のフォルダーにあるファイルを探して読み、回答します。',
  },
  ko: {
    askProjectPlaceholder: '‘{name}’ 프로젝트에서 할 일을 적어 주세요…',
    askProjectStarsPlaceholder:
      '‘{name}’ 프로젝트에서 할 일을 적어 주세요. 즐겨찾기한 파일도 봅니다…',
    askProjectIntro: '‘{name}’ 프로젝트 폴더의 파일을 찾아 읽고 답합니다.',
  },
  fr: {
    askProjectPlaceholder: 'Posez une question sur les fichiers du projet « {name} »…',
    askProjectStarsPlaceholder:
      'Posez une question sur les fichiers du projet « {name} » et vos fichiers favoris…',
    askProjectIntro:
      'Les réponses s’appuient sur les fichiers du dossier du projet « {name} », trouvés et lus au besoin.',
  },
  de: {
    askProjectPlaceholder: 'Fragen Sie zu den Dateien im Projekt „{name}“…',
    askProjectStarsPlaceholder:
      'Fragen Sie zu den Dateien im Projekt „{name}“ und Ihren Favoriten…',
    askProjectIntro:
      'Die Antworten stammen aus den Dateien im Projektordner „{name}“, die bei Bedarf gesucht und gelesen werden.',
  },
  es: {
    askProjectPlaceholder: 'Pregunta sobre los archivos del proyecto «{name}»…',
    askProjectStarsPlaceholder:
      'Pregunta sobre los archivos del proyecto «{name}» y tus archivos favoritos…',
    askProjectIntro:
      'Responde buscando y leyendo los archivos de la carpeta del proyecto «{name}».',
  },
  th: {
    askProjectPlaceholder: 'ถามเกี่ยวกับไฟล์ในโปรเจกต์ “{name}”…',
    askProjectStarsPlaceholder: 'ถามเกี่ยวกับไฟล์ในโปรเจกต์ “{name}” และไฟล์ที่ติดดาว…',
    askProjectIntro: 'จะค้นหาและอ่านไฟล์ในโฟลเดอร์ของโปรเจกต์ “{name}” เพื่อตอบ',
  },
  id: {
    askProjectPlaceholder: 'Tulis apa yang perlu dikerjakan di proyek “{name}”…',
    askProjectStarsPlaceholder:
      'Tulis apa yang perlu dikerjakan di proyek “{name}”, file berbintang juga bisa dipakai…',
    askProjectIntro:
      'Jawaban diambil dari file di folder proyek “{name}”, yang dicari dan dibaca sesuai kebutuhan.',
  },
  ru: {
    askProjectPlaceholder: 'Спросите о файлах проекта «{name}»…',
    askProjectStarsPlaceholder: 'Спросите о файлах проекта «{name}» и избранных файлах…',
    askProjectIntro:
      'Ответы берутся из файлов в папке проекта «{name}»: нужные файлы находятся и читаются по ходу.',
  },
  ar: {
    askProjectPlaceholder: 'اكتب ما تريد إنجازه في المشروع «{name}»…',
    askProjectStarsPlaceholder:
      'اكتب ما تريد إنجازه في المشروع «{name}»، مع إمكانية الرجوع إلى ملفاتك المفضلة…',
    askProjectIntro:
      'تأتي الإجابات من ملفات مجلد المشروع «{name}»، إذ يُبحث فيها وتُقرأ عند الحاجة.',
  },
  pt: {
    askProjectPlaceholder: 'Pergunte sobre os arquivos do projeto “{name}”…',
    askProjectStarsPlaceholder:
      'Pergunte sobre os arquivos do projeto “{name}” e seus arquivos favoritos…',
    askProjectIntro:
      'As respostas vêm dos arquivos da pasta do projeto “{name}”, procurados e lidos conforme necessário.',
  },
  it: {
    askProjectPlaceholder: 'Chiedi qualcosa sui file del progetto “{name}”…',
    askProjectStarsPlaceholder:
      'Chiedi qualcosa sui file del progetto “{name}” e sui tuoi file preferiti…',
    askProjectIntro:
      'Le risposte vengono dai file della cartella del progetto “{name}”, cercati e letti quando serve.',
  },
  pl: {
    askProjectPlaceholder: 'Zapytaj o pliki w projekcie „{name}”…',
    askProjectStarsPlaceholder: 'Zapytaj o pliki w projekcie „{name}” i ulubione pliki…',
    askProjectIntro:
      'Odpowiedzi opierają się na plikach z folderu projektu „{name}”, wyszukiwanych i czytanych w razie potrzeby.',
  },
  cs: {
    askProjectPlaceholder: 'Zeptejte se na soubory v projektu „{name}“…',
    askProjectStarsPlaceholder: 'Zeptejte se na soubory v projektu „{name}“ a na oblíbené soubory…',
    askProjectIntro:
      'Odpovědi vycházejí ze souborů ve složce projektu „{name}“, které se podle potřeby vyhledají a přečtou.',
  },
  nl: {
    askProjectPlaceholder: 'Vraag naar de bestanden in project ‘{name}’…',
    askProjectStarsPlaceholder:
      'Vraag naar de bestanden in project ‘{name}’ en je favoriete bestanden…',
    askProjectIntro:
      'Antwoorden komen uit de bestanden in de projectmap ‘{name}’, die waar nodig worden gezocht en gelezen.',
  },
  ms: {
    askProjectPlaceholder: 'Tulis kerja yang perlu dibuat dalam projek “{name}”…',
    askProjectStarsPlaceholder:
      'Tulis kerja yang perlu dibuat dalam projek “{name}”, fail kegemaran anda juga boleh digunakan…',
    askProjectIntro:
      'Jawapan diambil daripada fail dalam folder projek “{name}”, yang dicari dan dibaca apabila perlu.',
  },
  he: {
    askProjectPlaceholder: 'כתבו מה לעשות בפרויקט ״{name}״…',
    askProjectStarsPlaceholder: 'כתבו מה לעשות בפרויקט ״{name}״, גם בעזרת הקבצים המסומנים…',
    askProjectIntro:
      'התשובות מבוססות על הקבצים בתיקיית הפרויקט ״{name}״, שנמצאים ונקראים לפי הצורך.',
  },
  hi: {
    askProjectPlaceholder: 'लिखें कि प्रोजेक्ट “{name}” में क्या करना है…',
    askProjectStarsPlaceholder:
      'लिखें कि प्रोजेक्ट “{name}” में क्या करना है। स्टार की गई फ़ाइलें भी देखी जाएँगी…',
    askProjectIntro:
      'जवाब “{name}” प्रोजेक्ट फ़ोल्डर की फ़ाइलों से आते हैं, जिन्हें ज़रूरत के अनुसार खोजा और पढ़ा जाता है।',
  },
  'zh-TW': {
    askProjectPlaceholder: '就專案「{name}」中的檔案提問…',
    askProjectStarsPlaceholder: '就專案「{name}」中的檔案和收藏的檔案提問…',
    askProjectIntro: '會尋找並閱讀專案「{name}」資料夾中的檔案來回答。',
  },
  vi: {
    askProjectPlaceholder: 'Hỏi về các tệp trong dự án “{name}”…',
    askProjectStarsPlaceholder: 'Hỏi về các tệp trong dự án “{name}” và các tệp đã đánh dấu…',
    askProjectIntro:
      'Câu trả lời lấy từ các tệp trong thư mục dự án “{name}”, được tìm và đọc khi cần.',
  },
  tr: {
    askProjectPlaceholder: '“{name}” projesindeki dosyalar hakkında sorun…',
    askProjectStarsPlaceholder:
      '“{name}” projesindeki dosyalar ve yıldızlı dosyalarınız hakkında sorun…',
    askProjectIntro:
      'Yanıtlar “{name}” proje klasöründeki dosyalardan, gerektiğinde bulunup okunarak gelir.',
  },
})

export type KbAskProjectStringKey = keyof typeof zh

const translate = createI18n(kbAskProjectStrings)

export function kbAskProjectText(lang: Lang, key: KbAskProjectStringKey, params?: Params): string {
  return translate(lang, key, params)
}
