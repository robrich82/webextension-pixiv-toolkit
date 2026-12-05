class DateFormatter {
  declare date: Date;

  constructor(date: string | number | Date) {
    this.date = new Date(date);
  }

  static getDefault(date: string): DateFormatter {
    if (Number.isNaN(Date.parse(date))) {
      throw Error('Invalid date time');
    }

    return new DateFormatter(date);
  }

  paddingZero(num: number): string {
    return (num < 10 ? '0' : '') + num;
  }

  getYear(): string {
    return this.date.getFullYear() + '';
  }

  getMonth(): string {
    return this.paddingZero(this.date.getMonth() + 1);
  }

  getDay(): string {
    return this.paddingZero(this.date.getDate());
  }
}

export default DateFormatter;
