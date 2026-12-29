import type { WorkTexts } from './en'

export const ru: WorkTexts = {
  note: {
    started: 'ИИ начал писать документы: {count}',
    made: 'Создан файл {name}',
    madeAsHwpx: 'Создан файл {name}. Сохранить его как .hwp не получилось, поэтому он .hwpx.',
    asking: 'Вопросы по документу «{name}»: {count}',
    stopped: 'Остановлено документов: {count}',
    allMade: 'Все новые документы готовы: {count}',
    startedChanging: 'ИИ начал изменять документы: {count}',
    changed: 'Изменено мест в файле {name}: {count}',
    leftAsWritten:
      'Места в файле {name}, которые вы правили сами и которые остались как есть: {count}',
    nothingToChange: 'В файле {name} ничего менять не пришлось.',
    allChanged: 'Все документы изменены: {count}',
    allDone: 'Все документы готовы: {count}',
    waitsUnsaved: 'В файле {name} есть несохранённые изменения. ИИ ждёт, пока вы их сохраните.',
    waitsHeld: 'Файл {name} открыт в другой программе. ИИ ждёт, пока его закроют.',
    waitsDetached: 'Файл {name} открыт в отдельном окне. ИИ ждёт, пока это окно закроют.',
    waitsAiBusy: 'Во вкладке файла {name} отвечает ИИ. Эта работа ждёт, пока он закончит.',
    waitsRecovery:
      'В файле {name} есть данные для восстановления. Откройте документ и решите, что с ними делать, и ИИ продолжит.',
    waitsSameDocument: '{name} ждёт, пока закончится другая работа с этим же документом.',
    answerFailed: 'Не удалось написать заключительный ответ.',
  },
  shell: {
    closingMessage: 'ИИ ещё пишет документы.',
    closingDetail:
      'Осталось документов: {count}. Если закрыть сейчас, работа над ними остановится. Продолжить можно, когда вы снова откроете приложение.',
    stopAndClose: 'Остановить и закрыть',
    keepWriting: 'Писать дальше',
    notifyAsking: 'Есть вопросы по документу «{name}».',
    notifyStopped: 'Остановлено: {names}',
    notifyFinished: 'Все новые документы готовы: {names}',
    notifyDone: 'Все документы готовы: {names}',
    moreNames: '{names} и ещё {count}',
  },
}
