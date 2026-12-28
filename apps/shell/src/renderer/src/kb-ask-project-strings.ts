import { createI18n, defineStrings, type Lang, type Params } from '@genoffice/i18n'

/**
 * What the question panel says about its project in the project's own tab: the
 * input hint, the first line and a document saved into the folder. The chat
 * menu and the notice lines bring theirs from @genoffice/ui. `zh` defines the
 * key set.
 */
const zh = {
  askProjectPlaceholder: '就项目“{name}”中的文件提问…',
  askProjectStarsPlaceholder: '就项目“{name}”中的文件和收藏的文件提问…',
  askProjectIntro: '会查找并阅读项目“{name}”文件夹中的文件来回答。',
  askSavedToProject: '已保存到项目文件夹：{name}',
  askOpenCreated: '打开',
}

export const kbAskProjectStrings = defineStrings({
  zh,
  en: {
    askProjectPlaceholder: 'Ask about the files in the project “{name}”…',
    askProjectStarsPlaceholder:
      'Ask about the files in the project “{name}” and your starred files…',
    askProjectIntro:
      'Answers come from the files in the “{name}” project folder, found and read as needed.',
    askSavedToProject: 'Saved in the project folder: {name}',
    askOpenCreated: 'Open',
  },
  ja: {
    askProjectPlaceholder: 'プロジェクト「{name}」のファイルについて質問…',
    askProjectStarsPlaceholder: 'プロジェクト「{name}」のファイルとスター付きファイルについて質問…',
    askProjectIntro: 'プロジェクト「{name}」のフォルダーにあるファイルを探して読み、回答します。',
    askSavedToProject: 'プロジェクトフォルダーに保存しました: {name}',
    askOpenCreated: '開く',
  },
  ko: {
    askProjectPlaceholder: '‘{name}’ 프로젝트의 파일에 대해 질문…',
    askProjectStarsPlaceholder: '‘{name}’ 프로젝트의 파일과 즐겨찾기한 파일에 대해 질문…',
    askProjectIntro: '‘{name}’ 프로젝트 폴더의 파일을 찾아 읽고 답합니다.',
    askSavedToProject: '프로젝트 폴더에 저장함: {name}',
    askOpenCreated: '열기',
  },
  fr: {
    askProjectPlaceholder: 'Posez une question sur les fichiers du projet « {name} »…',
    askProjectStarsPlaceholder:
      'Posez une question sur les fichiers du projet « {name} » et vos fichiers favoris…',
    askProjectIntro:
      'Les réponses s’appuient sur les fichiers du dossier du projet « {name} », trouvés et lus au besoin.',
    askSavedToProject: 'Enregistré dans le dossier du projet : {name}',
    askOpenCreated: 'Ouvrir',
  },
  de: {
    askProjectPlaceholder: 'Fragen Sie zu den Dateien im Projekt „{name}“…',
    askProjectStarsPlaceholder:
      'Fragen Sie zu den Dateien im Projekt „{name}“ und Ihren Favoriten…',
    askProjectIntro:
      'Die Antworten stammen aus den Dateien im Projektordner „{name}“, die bei Bedarf gesucht und gelesen werden.',
    askSavedToProject: 'Im Projektordner gespeichert: {name}',
    askOpenCreated: 'Öffnen',
  },
  es: {
    askProjectPlaceholder: 'Pregunta sobre los archivos del proyecto «{name}»…',
    askProjectStarsPlaceholder:
      'Pregunta sobre los archivos del proyecto «{name}» y tus archivos favoritos…',
    askProjectIntro:
      'Responde buscando y leyendo los archivos de la carpeta del proyecto «{name}».',
    askSavedToProject: 'Guardado en la carpeta del proyecto: {name}',
    askOpenCreated: 'Abrir',
  },
  th: {
    askProjectPlaceholder: 'ถามเกี่ยวกับไฟล์ในโปรเจกต์ “{name}”…',
    askProjectStarsPlaceholder: 'ถามเกี่ยวกับไฟล์ในโปรเจกต์ “{name}” และไฟล์ที่ติดดาว…',
    askProjectIntro: 'จะค้นหาและอ่านไฟล์ในโฟลเดอร์ของโปรเจกต์ “{name}” เพื่อตอบ',
    askSavedToProject: 'บันทึกในโฟลเดอร์โปรเจกต์แล้ว: {name}',
    askOpenCreated: 'เปิด',
  },
  id: {
    askProjectPlaceholder: 'Tanya tentang file di proyek “{name}”…',
    askProjectStarsPlaceholder: 'Tanya tentang file di proyek “{name}” dan file berbintang…',
    askProjectIntro:
      'Jawaban diambil dari file di folder proyek “{name}”, yang dicari dan dibaca sesuai kebutuhan.',
    askSavedToProject: 'Disimpan di folder proyek: {name}',
    askOpenCreated: 'Buka',
  },
  ru: {
    askProjectPlaceholder: 'Спросите о файлах проекта «{name}»…',
    askProjectStarsPlaceholder: 'Спросите о файлах проекта «{name}» и избранных файлах…',
    askProjectIntro:
      'Ответы берутся из файлов в папке проекта «{name}»: нужные файлы находятся и читаются по ходу.',
    askSavedToProject: 'Сохранено в папке проекта: {name}',
    askOpenCreated: 'Открыть',
  },
  ar: {
    askProjectPlaceholder: 'اسأل عن الملفات في المشروع «{name}»…',
    askProjectStarsPlaceholder: 'اسأل عن الملفات في المشروع «{name}» وعن ملفاتك المفضلة…',
    askProjectIntro:
      'تأتي الإجابات من ملفات مجلد المشروع «{name}»، إذ يُبحث فيها وتُقرأ عند الحاجة.',
    askSavedToProject: 'حُفظ في مجلد المشروع: {name}',
    askOpenCreated: 'فتح',
  },
  pt: {
    askProjectPlaceholder: 'Pergunte sobre os arquivos do projeto “{name}”…',
    askProjectStarsPlaceholder:
      'Pergunte sobre os arquivos do projeto “{name}” e seus arquivos favoritos…',
    askProjectIntro:
      'As respostas vêm dos arquivos da pasta do projeto “{name}”, procurados e lidos conforme necessário.',
    askSavedToProject: 'Salvo na pasta do projeto: {name}',
    askOpenCreated: 'Abrir',
  },
  it: {
    askProjectPlaceholder: 'Chiedi qualcosa sui file del progetto “{name}”…',
    askProjectStarsPlaceholder:
      'Chiedi qualcosa sui file del progetto “{name}” e sui tuoi file preferiti…',
    askProjectIntro:
      'Le risposte vengono dai file della cartella del progetto “{name}”, cercati e letti quando serve.',
    askSavedToProject: 'Salvato nella cartella del progetto: {name}',
    askOpenCreated: 'Apri',
  },
  pl: {
    askProjectPlaceholder: 'Zapytaj o pliki w projekcie „{name}”…',
    askProjectStarsPlaceholder: 'Zapytaj o pliki w projekcie „{name}” i ulubione pliki…',
    askProjectIntro:
      'Odpowiedzi opierają się na plikach z folderu projektu „{name}”, wyszukiwanych i czytanych w razie potrzeby.',
    askSavedToProject: 'Zapisano w folderze projektu: {name}',
    askOpenCreated: 'Otwórz',
  },
  cs: {
    askProjectPlaceholder: 'Zeptejte se na soubory v projektu „{name}“…',
    askProjectStarsPlaceholder: 'Zeptejte se na soubory v projektu „{name}“ a na oblíbené soubory…',
    askProjectIntro:
      'Odpovědi vycházejí ze souborů ve složce projektu „{name}“, které se podle potřeby vyhledají a přečtou.',
    askSavedToProject: 'Uloženo do složky projektu: {name}',
    askOpenCreated: 'Otevřít',
  },
  nl: {
    askProjectPlaceholder: 'Vraag naar de bestanden in project ‘{name}’…',
    askProjectStarsPlaceholder:
      'Vraag naar de bestanden in project ‘{name}’ en je favoriete bestanden…',
    askProjectIntro:
      'Antwoorden komen uit de bestanden in de projectmap ‘{name}’, die waar nodig worden gezocht en gelezen.',
    askSavedToProject: 'Opgeslagen in de projectmap: {name}',
    askOpenCreated: 'Openen',
  },
  ms: {
    askProjectPlaceholder: 'Tanya tentang fail dalam projek “{name}”…',
    askProjectStarsPlaceholder: 'Tanya tentang fail dalam projek “{name}” dan fail kegemaran anda…',
    askProjectIntro:
      'Jawapan diambil daripada fail dalam folder projek “{name}”, yang dicari dan dibaca apabila perlu.',
    askSavedToProject: 'Disimpan dalam folder projek: {name}',
    askOpenCreated: 'Buka',
  },
  he: {
    askProjectPlaceholder: 'שאלו על הקבצים בפרויקט ״{name}״…',
    askProjectStarsPlaceholder: 'שאלו על הקבצים בפרויקט ״{name}״ ועל הקבצים המסומנים…',
    askProjectIntro:
      'התשובות מבוססות על הקבצים בתיקיית הפרויקט ״{name}״, שנמצאים ונקראים לפי הצורך.',
    askSavedToProject: 'נשמר בתיקיית הפרויקט: {name}',
    askOpenCreated: 'פתיחה',
  },
  hi: {
    askProjectPlaceholder: 'प्रोजेक्ट “{name}” की फ़ाइलों के बारे में पूछें…',
    askProjectStarsPlaceholder:
      'प्रोजेक्ट “{name}” की फ़ाइलों और स्टार की गई फ़ाइलों के बारे में पूछें…',
    askProjectIntro:
      'जवाब “{name}” प्रोजेक्ट फ़ोल्डर की फ़ाइलों से आते हैं, जिन्हें ज़रूरत के अनुसार खोजा और पढ़ा जाता है।',
    askSavedToProject: 'प्रोजेक्ट फ़ोल्डर में सहेजा गया: {name}',
    askOpenCreated: 'खोलें',
  },
  'zh-TW': {
    askProjectPlaceholder: '就專案「{name}」中的檔案提問…',
    askProjectStarsPlaceholder: '就專案「{name}」中的檔案和收藏的檔案提問…',
    askProjectIntro: '會尋找並閱讀專案「{name}」資料夾中的檔案來回答。',
    askSavedToProject: '已儲存到專案資料夾：{name}',
    askOpenCreated: '開啟',
  },
  vi: {
    askProjectPlaceholder: 'Hỏi về các tệp trong dự án “{name}”…',
    askProjectStarsPlaceholder: 'Hỏi về các tệp trong dự án “{name}” và các tệp đã đánh dấu…',
    askProjectIntro:
      'Câu trả lời lấy từ các tệp trong thư mục dự án “{name}”, được tìm và đọc khi cần.',
    askSavedToProject: 'Đã lưu vào thư mục dự án: {name}',
    askOpenCreated: 'Mở',
  },
  tr: {
    askProjectPlaceholder: '“{name}” projesindeki dosyalar hakkında sorun…',
    askProjectStarsPlaceholder:
      '“{name}” projesindeki dosyalar ve yıldızlı dosyalarınız hakkında sorun…',
    askProjectIntro:
      'Yanıtlar “{name}” proje klasöründeki dosyalardan, gerektiğinde bulunup okunarak gelir.',
    askSavedToProject: 'Proje klasörüne kaydedildi: {name}',
    askOpenCreated: 'Aç',
  },
})

export type KbAskProjectStringKey = keyof typeof zh

const translate = createI18n(kbAskProjectStrings)

export function kbAskProjectText(lang: Lang, key: KbAskProjectStringKey, params?: Params): string {
  return translate(lang, key, params)
}
