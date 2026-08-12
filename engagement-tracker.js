/**
 * PixelRuler — Engagement Tracker
 * Lightweight usage-analytics module (100% local, no external calls).
 * Tracks feature adoption, session patterns, retention signals, and milestones.
 * All data stored in chrome.storage.local — never transmitted anywhere.
 */

const EngagementTracker = {
  STORAGE_KEY: 'pixelruler_engagement',

  async getData() {
    const result = await chrome.storage.local.get(this.STORAGE_KEY);
    return result[this.STORAGE_KEY] || {
      installDate: null,
      totalOpens: 0,
      sessionsPerDay: {},
      featureUsage: {
        ruler_measure: 0,
        inspect_element: 0,
        toggle_grid: 0,
        place_guide: 0,
        spacing_measure: 0,
        copy_value: 0,
        export_measurements: 0,
        change_unit: 0,
        change_settings: 0,
        clear_all: 0,
        clear_guides: 0,
        pin_inspection: 0,
        snap_to_grid: 0,
        remove_measurement: 0,
        toggle_dark_mode: 0,
        view_history: 0
      },
      streaks: {
        current: 0,
        longest: 0,
        lastActiveDate: null
      },
      milestones: {
        first_open: false,
        first_measure: false,
        first_inspect: false,
        first_grid: false,
        first_guide: false,
        first_spacing: false,
        ten_measures: false,
        fifty_measures: false,
        hundred_measures: false,
        tried_all_tools: false,
        power_user: false,
        precision_master: false,
        guide_guru: false,
        export_pro: false,
        week_streak: false,
        month_streak: false,
        unit_switcher: false,
        dark_mode_fan: false
      }
    };
  },

  async save(data) {
    await chrome.storage.local.set({ [this.STORAGE_KEY]: data });
  },

  async trackOpen() {
    const data = await this.getData();
    data.totalOpens++;

    if (!data.milestones.first_open) {
      data.milestones.first_open = true;
    }

    const today = new Date().toISOString().split('T')[0];
    data.sessionsPerDay[today] = (data.sessionsPerDay[today] || 0) + 1;

    // Streak tracking
    if (data.streaks.lastActiveDate !== today) {
      const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
      if (data.streaks.lastActiveDate === yesterday) {
        data.streaks.current++;
      } else if (data.streaks.lastActiveDate) {
        data.streaks.current = 1;
      } else {
        data.streaks.current = 1;
      }
      data.streaks.longest = Math.max(data.streaks.longest, data.streaks.current);
      data.streaks.lastActiveDate = today;

      if (data.streaks.current >= 7) data.milestones.week_streak = true;
      if (data.streaks.current >= 30) data.milestones.month_streak = true;
    }

    await this.save(data);
    return data;
  },

  async trackFeature(feature) {
    const data = await this.getData();

    if (data.featureUsage[feature] !== undefined) {
      data.featureUsage[feature]++;
    }

    // Feature-specific milestones
    switch (feature) {
      case 'ruler_measure':
        data.milestones.first_measure = true;
        if (data.featureUsage.ruler_measure >= 10) data.milestones.ten_measures = true;
        if (data.featureUsage.ruler_measure >= 50) data.milestones.fifty_measures = true;
        if (data.featureUsage.ruler_measure >= 100) data.milestones.hundred_measures = true;
        break;
      case 'inspect_element':
        data.milestones.first_inspect = true;
        break;
      case 'toggle_grid':
        data.milestones.first_grid = true;
        break;
      case 'place_guide':
        data.milestones.first_guide = true;
        if (data.featureUsage.place_guide >= 5) data.milestones.guide_guru = true;
        break;
      case 'spacing_measure':
        data.milestones.first_spacing = true;
        break;
      case 'snap_to_grid':
        if (data.featureUsage.snap_to_grid >= 10) data.milestones.precision_master = true;
        break;
      case 'export_measurements':
        data.milestones.export_pro = true;
        break;
      case 'change_unit':
        data.milestones.unit_switcher = true;
        break;
      case 'toggle_dark_mode':
        data.milestones.dark_mode_fan = true;
        break;
    }

    // Tried all tools
    if (data.featureUsage.ruler_measure > 0 &&
        data.featureUsage.inspect_element > 0 &&
        data.featureUsage.toggle_grid > 0 &&
        data.featureUsage.place_guide > 0 &&
        data.featureUsage.spacing_measure > 0) {
      data.milestones.tried_all_tools = true;
    }

    // Power user: 8+ distinct features used
    const featuresUsed = Object.values(data.featureUsage).filter(v => v > 0).length;
    if (featuresUsed >= 8) data.milestones.power_user = true;

    await this.save(data);
  },

  async setInstallDate() {
    const data = await this.getData();
    if (!data.installDate) {
      data.installDate = new Date().toISOString();
      await this.save(data);
    }
  },

  async getRetentionSummary() {
    const data = await this.getData();
    const installDate = data.installDate ? new Date(data.installDate) : new Date();
    const daysSinceInstall = Math.floor((Date.now() - installDate.getTime()) / 86400000);
    const activeDays = Object.keys(data.sessionsPerDay).length;

    return {
      daysSinceInstall,
      activeDays,
      retentionRate: daysSinceInstall > 0 ? Math.round((activeDays / daysSinceInstall) * 100) : 100,
      currentStreak: data.streaks.current,
      longestStreak: data.streaks.longest,
      avgSessionsPerDay: activeDays > 0 ? Math.round(data.totalOpens / activeDays * 10) / 10 : 0,
      milestones: data.milestones,
      featuresUsedCount: Object.values(data.featureUsage).filter(v => v > 0).length,
      totalFeatures: Object.keys(data.featureUsage).length
    };
  },

  async getUnlockedMilestones() {
    const data = await this.getData();
    const labels = {
      first_open: '🎉 First Open',
      first_measure: '📏 First Measurement',
      first_inspect: '🔍 First Inspection',
      first_grid: '📐 First Grid Toggle',
      first_guide: '📌 First Guide Placed',
      first_spacing: '↔️ First Spacing Check',
      ten_measures: '🏆 10 Measurements',
      fifty_measures: '⭐ 50 Measurements',
      hundred_measures: '👑 100 Measurements',
      tried_all_tools: '🎯 Tried All Tools',
      power_user: '⚡ Power User',
      precision_master: '🎯 Precision Master',
      guide_guru: '📌 Guide Guru',
      export_pro: '📤 Export Pro',
      week_streak: '🔥 7-Day Streak',
      month_streak: '💪 30-Day Streak',
      unit_switcher: '🔄 Unit Switcher',
      dark_mode_fan: '🌙 Dark Mode Fan'
    };

    return Object.entries(data.milestones)
      .filter(([, unlocked]) => unlocked)
      .map(([key]) => ({
        key,
        label: labels[key] || key
      }));
  }
};

if (typeof window !== 'undefined') {
  window.EngagementTracker = EngagementTracker;
}
