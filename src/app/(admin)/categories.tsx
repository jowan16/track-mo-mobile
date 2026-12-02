// ui-polish: type-scale
import { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'

import { AdminShell, adminColors } from '@/components/admin/AdminShell'
import { AppIcon } from '@/components/AppIcon'
import { CategoryIcon, CATEGORY_ICON_OPTIONS } from '@/components/CategoryIcon'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/services/supabase'
import { validateCategoryDraft } from '@/utils/adminHelpers'
import { isSavingsExpenseCategory } from '@/utils/categoryHelpers'

type Category = {
  id: number
  slug: string
  name: string
  icon: string
  color: string
  bg: string
  is_active: boolean
  show_in_picker: boolean
  sort_order: number
}
type Draft = { id: number | null; name: string; color: string; icon: string; show: boolean }

const emptyDraft: Draft = { id: null, name: '', color: '#0F766E', icon: 'coins', show: true }

export default function AdminCategoriesScreen() {
  const { profile } = useAuth()
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [nameError, setNameError] = useState('')
  const [colorError, setColorError] = useState('')
  const [showError, setShowError] = useState('')
  const [saving, setSaving] = useState(false)
  const [iconSearch, setIconSearch] = useState('')
  const [iconPickerOpen, setIconPickerOpen] = useState(false)
  const [selectedIconGroup, setSelectedIconGroup] = useState('Financial')
  const previewColor = draft?.color && /^#[0-9a-fA-F]{6}$/.test(draft.color) ? draft.color : '#0F766E'

  const loadCategories = useCallback(async () => {
    try {
      const { data, error: queryError } = await supabase
        .from('categories')
        .select('id, slug, name, icon, color, bg, is_active, show_in_picker, sort_order')
        .is('user_id', null)
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
      if (queryError) throw queryError
      setError('')
      // Hide the legacy Savings expense category from admin management.
      // This does not update or delete its historical database row.
      setCategories(((data ?? []) as Category[]).filter((category) =>
        !isSavingsExpenseCategory(category),
      ))
    } catch (queryError) {
      console.error('Admin category loading error:', queryError)
      setError('Unable to load categories. Check your connection and retry.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const initialLoad = setTimeout(loadCategories, 0)
    const channel = supabase
      .channel('admin-default-categories')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, () => {
        void loadCategories()
      })
      .subscribe()
    return () => {
      clearTimeout(initialLoad)
      void supabase.removeChannel(channel)
    }
  }, [loadCategories])

  const openNew = () => {
    setNameError('')
    setColorError('')
    setShowError('')
    setIconSearch('')
    setIconPickerOpen(false)
    setSelectedIconGroup('Financial')
    setDraft({ ...emptyDraft })
  }

  const openEdit = (category: Category) => {
    setNameError('')
    setColorError('')
    setShowError('')
    setIconSearch('')
    setIconPickerOpen(false)
    setSelectedIconGroup('Financial')
    setDraft({
      id: category.id,
      name: category.name,
      color: category.color,
      icon: category.icon,
      show: category.show_in_picker,
    })
  }

  const saveDraft = async () => {
    if (!draft || saving) return
    setNameError('')
    setColorError('')
    setShowError('')
    const validation = validateCategoryDraft(draft, categories)
    setNameError(validation.name ?? '')
    setColorError(validation.color ?? '')
    setShowError(validation.show ?? '')
    if (Object.keys(validation).length > 0) return

    setSaving(true)
    const name = draft.name.trim()
    const color = draft.color.toUpperCase()
    const row = {
      name,
      color,
      bg: `${color}22`,
      icon: draft.icon,
      show_in_picker: draft.show,
    }

    try {
      if (draft.id === null) {
        const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        const slug = `${slugBase}-${Date.now().toString(36)}`
        const sort_order = Math.max(0, ...categories.map((c) => c.sort_order)) + 1
        const { error: insertError } = await supabase.rpc('admin_save_default_category', {
          p_category_id: null,
          p_name: name,
          p_slug: slug,
          p_icon: row.icon,
          p_color: row.color,
          p_bg: row.bg,
          p_show_in_picker: row.show_in_picker,
          p_sort_order: sort_order,
        })
        if (insertError) throw insertError
      } else {
        const { error: updateError } = await supabase.rpc('admin_save_default_category', {
          p_category_id: draft.id,
          p_name: name,
          p_slug: null,
          p_icon: row.icon,
          p_color: row.color,
          p_bg: row.bg,
          p_show_in_picker: row.show_in_picker,
          p_sort_order: null,
        })
        if (updateError) throw updateError
      }
      setDraft(null)
      await loadCategories()
      Alert.alert('Saved', 'Category changes have been saved.')
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : ''
      const message = err instanceof Error ? err.message.toLowerCase() : ''
      if (code === '23505' || message.includes('duplicate') || message.includes('already exists')) {
        setNameError('This category already exists. Please enter a different name.')
      } else {
        console.error('Admin category save error:', err)
        Alert.alert('Save failed', 'Unable to save this category. Check your connection and try again.')
      }
    } finally {
      setSaving(false)
    }
  }


  const softDeleteCategory = (category: Category) => {
    if (
      category.is_active &&
      categories.filter((item) => item.id !== category.id && item.is_active && item.show_in_picker).length === 0
    ) {
      Alert.alert('Keep one category available', 'At least one active category must remain available to users.')
      return
    }

    Alert.alert(
      'Delete category?',
      `“${category.name}” will be hidden from category selection. Existing expenses and budgets will be preserved.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (saving) return
              setSaving(true)
              try {
                const { error: deleteError } = await supabase.rpc('admin_soft_delete_default_category', {
                  p_category_id: category.id,
                })
                if (deleteError) throw deleteError
                await loadCategories()
                Alert.alert('Category deleted', 'The category is hidden. Historical records remain unchanged.')
              } catch (error) {
                console.error('Admin category deletion error:', error)
                const message = error instanceof Error ? error.message.toLowerCase() : ''
                Alert.alert(
                  'Unable to delete category',
                  message.includes('remain visible')
                    ? 'At least one active category must remain visible in the picker.'
                    : 'Unable to delete this category. Check your connection and try again.',
                )
              } finally {
                setSaving(false)
              }
            })()
          },
        },
      ],
    )
  }


  return (
    <AdminShell title="Default categories" subtitle="Manage the category options users can select after their first login.">
      <Pressable accessibilityRole="button" style={styles.newButton} onPress={openNew}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <AppIcon name="add" color={styles.newButtonText.color} size={16} />
          <Text style={styles.newButtonText}>New category</Text>
        </View>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? (
        <ActivityIndicator color={adminColors.primary} style={{ margin: 28 }} />
      ) : categories.length === 0 ? (
        <Text style={styles.empty}>No categories found.</Text>
      ) : categories.map((category) => (
        <View key={category.id} style={[styles.categoryCard, !category.is_active && styles.disabledCard]}>
          <View style={[styles.iconBox, { backgroundColor: category.bg || '#E9F3F0' }]}>
            <CategoryIcon icon={category.icon} color={category.color || adminColors.primary} size={40} />
          </View>
          <View style={styles.categoryInfo}>
            <Text style={styles.categoryName}>{category.name}</Text>
            <Text style={styles.categoryMeta}>
              {!category.is_active ? 'Disabled' : category.show_in_picker ? 'Shown in picker' : 'Hidden from picker'}
            </Text>
          </View>
          <Pressable accessibilityRole="button" style={styles.editButton} onPress={() => openEdit(category)}>
            <Text style={styles.editText}>Edit</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.removeButton} onPress={() => softDeleteCategory(category)} disabled={saving}>
            <Text style={styles.removeText}>Delete</Text>
          </Pressable>
        </View>
      ))}

      <Modal transparent visible={!!draft} animationType="slide" onRequestClose={() => { if (!saving) setDraft(null) }}>
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            style={styles.modalKeyboard}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{draft?.id === null ? 'New category' : 'Edit category'}</Text>
              <Text style={styles.fieldLabel}>Name</Text>
              <TextInput
                value={draft?.name ?? ''}
                onChangeText={(value) => setDraft((current) => current ? { ...current, name: value } : current)}
                placeholder="Category name"
                style={styles.input}
                maxLength={60}
              />
              {nameError ? <Text style={styles.fieldError}>{nameError}</Text> : null}

              <Text style={styles.fieldLabel}>Color palette</Text>
              <View style={styles.colorPreviewRow}>
                <View style={[styles.colorPreview, { backgroundColor: previewColor }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.previewTitle}>Live preview</Text>
                  <Text style={styles.previewHex}>{draft?.color?.toUpperCase() || '#0F766E'}</Text>
                </View>
              </View>
              <View style={styles.colorPalette}>
                {['#0F766E','#0D9488','#14B8A6','#2563EB','#3B82F6','#6366F1','#7C3AED','#A855F7','#DB2777','#E11D48','#DC2626','#EA580C','#D97706','#CA8A04','#65A30D','#16A34A','#4B5754','#30413A','#1F2937','#111827','#F97316','#F43F5E','#06B6D4','#84CC16'].map((color) => (
                  <Pressable accessibilityRole="button" key={color} onPress={() => setDraft((current) => current ? { ...current, color } : current)} style={[styles.colorSwatch, { backgroundColor: color }, draft?.color?.toUpperCase() === color && styles.colorSwatchActive]} />
                ))}
              </View>
              <Text style={styles.fieldLabel}>Custom HEX color</Text>
              <TextInput
                value={draft?.color ?? ''}
                onChangeText={(value) => setDraft((current) => current ? { ...current, color: value } : current)}
                placeholder="#0F766E"
                autoCapitalize="characters"
                style={styles.input}
                maxLength={7}
              />
              {colorError ? <Text style={styles.fieldError}>{colorError}</Text> : null}

              <Text style={styles.fieldLabel}>Icon</Text>
              <Pressable
                style={styles.iconPickerTrigger}
                onPress={() => setIconPickerOpen((open) => !open)}
                accessibilityRole="button"
                accessibilityState={{ expanded: iconPickerOpen }}
                accessibilityLabel={iconPickerOpen ? 'Close icon selector' : 'Choose category icon'}
              >
                <CategoryIcon icon={draft?.icon ?? 'coins'} color={previewColor} size={38} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.previewTitle}>Selected icon</Text>
                  <Text style={styles.previewHex}>{draft?.icon?.startsWith('custom:') ? 'Saved custom image' : CATEGORY_ICON_OPTIONS.find((item) => item.key === draft?.icon)?.name || 'Choose an icon'}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={styles.iconPickerAction}>{iconPickerOpen ? 'Close' : 'Choose'}</Text>
                  <AppIcon name={iconPickerOpen ? 'remove' : 'add'} color={styles.iconPickerAction.color} size={14} />
                </View>
              </Pressable>
              {iconPickerOpen ? (
                <View style={styles.iconPickerPanel}>
                  <TextInput value={iconSearch} onChangeText={setIconSearch} placeholder="Search icons in this category" placeholderTextColor="#6B7A75" style={styles.input} autoCapitalize="none" />
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    nestedScrollEnabled
                    directionalLockEnabled
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.iconCategoryNav}
                  >
                    {Array.from(new Set(CATEGORY_ICON_OPTIONS.map((item) => item.group))).map((group) => {
                      const active = selectedIconGroup === group
                      return (
                        <Pressable
                          key={group}
                          onPress={() => {
                            setSelectedIconGroup(group)
                            setIconSearch('')
                          }}
                          style={[styles.iconCategoryTab, active && styles.iconCategoryTabActive]}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.iconCategoryTabText, active && styles.iconCategoryTabTextActive]}>{group}</Text>
                        </Pressable>
                      )
                    })}
                  </ScrollView>
                  <View style={styles.iconLibrary}>
                    <Text style={styles.iconGroupTitle}>{selectedIconGroup}</Text>
                    <View style={styles.iconChoices}>
                      {CATEGORY_ICON_OPTIONS.filter((item) => item.group === selectedIconGroup && (item.name + ' ' + item.key).toLowerCase().includes(iconSearch.trim().toLowerCase())).map((item) => (
                        <Pressable
                          key={item.key}
                          onPress={() => {
                            setDraft((current) => current ? { ...current, icon: item.key } : current)
                            setIconPickerOpen(false)
                            setIconSearch('')
                          }}
                          style={styles.iconChoice}
                          accessibilityRole="button"
                          accessibilityLabel={item.name + ', ' + item.group}
                          accessibilityState={{ selected: draft?.icon === item.key }}
                        >
                          <CategoryIcon icon={item.key} color={draft?.icon === item.key ? adminColors.primary : '#4B5754'} size={29} />
                          <Text style={[styles.iconChoiceText, draft?.icon === item.key && styles.iconChoiceLabelActive]} numberOfLines={1}>{item.name}</Text>
                        </Pressable>
                      ))}
                    </View>
                    {CATEGORY_ICON_OPTIONS.filter((item) => item.group === selectedIconGroup && (item.name + ' ' + item.key).toLowerCase().includes(iconSearch.trim().toLowerCase())).length === 0 ? (
                      <Text style={styles.iconEmpty}>No icons found in this category.</Text>
                    ) : null}
                  </View>
                </View>
              ) : null}
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Show in first-login picker</Text>
                  <Text style={styles.switchHint}>Users can select this category during onboarding.</Text>
                </View>
                <Switch
                  value={draft?.show ?? false}
                  onValueChange={(value) => setDraft((current) => current ? { ...current, show: value } : current)}
                  trackColor={{ true: adminColors.primary }}
                />
              </View>
              {showError ? <Text style={styles.fieldError}>{showError}</Text> : null}

              <View style={styles.modalActions}>
                <Pressable accessibilityRole="button" style={styles.cancelButton} onPress={() => setDraft(null)} disabled={saving}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={styles.newButton} onPress={saveDraft} disabled={saving}>
                  <Text style={styles.newButtonText}>{saving ? 'Saving…' : 'Save changes'}</Text>
                </Pressable>
              </View>
            </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </View>
      </Modal>


    </AdminShell>
  )
}

const styles = StyleSheet.create({
  newButton: { alignSelf: 'flex-start', backgroundColor: adminColors.primary, borderRadius: 9, paddingHorizontal: 14, paddingVertical: 11 },
  newButtonText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' },
  error: { color: adminColors.danger, backgroundColor: '#FEECEC', padding: 11, borderRadius: 9, fontSize: 12.5 },
  empty: { color: adminColors.muted, textAlign: 'center', padding: 25, backgroundColor: '#FFFFFF', borderRadius: 12 },
  categoryCard: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: adminColors.border, padding: 11, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  disabledCard: { opacity: 0.6 },
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  iconGlyph: { fontSize: 21, fontWeight: '900' },
  categoryInfo: { flex: 1, minWidth: 100 },
  categoryName: { color: adminColors.text, fontSize: 13, fontWeight: '900' },
  categoryMeta: { color: adminColors.muted, fontSize: 11, marginTop: 4 },
  editButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 8 },
  editText: { color: adminColors.primary, fontSize: 12, fontWeight: '900' },
  removeButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 9, paddingVertical: 8 },
  removeText: { color: adminColors.danger, fontSize: 12, fontWeight: '900' },
  modalBackdrop: { flex: 1, backgroundColor: '#0F172A88', justifyContent: 'center', padding: 17 },
  modalKeyboard: { flex: 1, justifyContent: 'center' },
  modalScroll: { flexGrow: 1, justifyContent: 'center' },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, gap: 9 },
  modalTitle: { color: adminColors.text, fontSize: 17, fontWeight: '900', marginBottom: 4 },
  fieldLabel: { color: adminColors.text, fontSize: 12.5, fontWeight: '800', marginTop: 4 },
  input: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: adminColors.border, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10, color: adminColors.text, fontSize: 13 },
  fieldError: { color: adminColors.danger, fontSize: 12 },
  iconPickerTrigger: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7, paddingHorizontal: 2, minHeight: 58 },
  iconPickerAction: { color: adminColors.primary, fontSize: 12.5, fontWeight: '900' },
  iconPickerPanel: { gap: 10, paddingTop: 4, paddingBottom: 5 },
  iconCategoryNav: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 3, paddingRight: 10 },
  iconCategoryTab: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: '#E4E8E5', backgroundColor: '#FFFFFF' },
  iconCategoryTabActive: { backgroundColor: adminColors.primary, borderColor: adminColors.primary },
  iconCategoryTabText: { color: '#4B5754', fontSize: 12, fontWeight: '700' },
  iconCategoryTabTextActive: { color: '#FFFFFF', fontWeight: '900' },
  iconLibrary: { gap: 9, minHeight: 82 },
  iconGroupTitle: { color: adminColors.muted, fontSize: 12, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.6 },
  iconChoices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 15, rowGap: 12 },
  iconEmpty: { color: adminColors.muted, fontSize: 12, paddingVertical: 12 },
  colorPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 11, backgroundColor: '#F6F7F5' },
  colorPreview: { width: 42, height: 42, borderRadius: 12, borderWidth: 1, borderColor: '#00000018' },
  previewTitle: { color: adminColors.text, fontSize: 12.5, fontWeight: '900' },
  previewHex: { color: adminColors.muted, fontSize: 12, marginTop: 3 },
  colorPalette: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, paddingVertical: 5 },
  colorSwatch: { width: 28, height: 28, borderRadius: 15, borderWidth: 1, borderColor: '#00000018' },
  colorSwatchActive: { borderWidth: 3, borderColor: adminColors.text, transform: [{ scale: 1.12 }] },
  iconPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 11, backgroundColor: '#F6F7F5' },
  iconChoice: { width: 62, minHeight: 58, paddingVertical: 3, alignItems: 'center', justifyContent: 'center', gap: 4 },
  iconChoiceText: { color: '#4B5754', fontSize: 11, fontWeight: '600', textAlign: 'center', maxWidth: '100%' },
  iconChoiceLabelActive: { color: adminColors.primary, fontWeight: '900' },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 5 },
  switchHint: { color: adminColors.muted, fontSize: 11, marginTop: 2 },
  modalActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 9, marginTop: 10 },
  cancelButton: { borderWidth: 1, borderColor: adminColors.border, borderRadius: 9, paddingHorizontal: 14, paddingVertical: 11 },
  cancelText: { color: adminColors.text, fontSize: 12.5, fontWeight: '800' },
})
