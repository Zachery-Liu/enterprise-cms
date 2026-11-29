<script setup lang="ts">
import { onMounted, reactive, ref, shallowRef } from 'vue';
import { ElAlert, ElButton, ElCard, ElDatePicker, ElDescriptions, ElDescriptionsItem, ElDialog, ElForm, ElFormItem, ElInput, ElOption, ElPagination, ElSelect, ElTable, ElTableColumn, ElTag } from 'element-plus';
import { Refresh, Search } from '@element-plus/icons-vue';
import { errorText } from '../api';
import { displayDate } from '../models';
import { dateFilters, useSystemPage, type OperationLog } from '../system';

const emptyFilters = () => ({
  operatorName: '', operatorId: '', module: '', action: '', result: '',
  from: null as Date | null, to: null as Date | null
});
const filters = reactive(emptyFilters());
const { records, total, page, size, busy, error, load, search, resize } = useSystemPage<OperationLog>('operation-logs');
const validationError = ref('');
const selected = shallowRef<OperationLog>();

function filter() {
  validationError.value = '';
  try {
    void search({
      operatorName: filters.operatorName.trim(), operatorId: filters.operatorId.trim(),
      module: filters.module.trim().toUpperCase(), action: filters.action.trim().toUpperCase(),
      result: filters.result, ...dateFilters(filters.from, filters.to)
    });
  } catch (failure) {
    validationError.value = errorText(failure);
  }
}

function reset() {
  Object.assign(filters, emptyFilters());
  filter();
}

onMounted(() => void load());
</script>

<template>
  <section>
    <header class="admin-page-heading"><h1>操作日志</h1></header>
    <el-alert v-if="validationError || error" :title="validationError || error" type="error" show-icon :closable="false" class="page-alert" />

    <el-card shadow="never" class="admin-panel admin-filter-panel">
      <el-form :model="filters" label-position="top" @submit.prevent="filter">
        <div class="admin-filter-grid">
          <el-form-item label="操作者名称">
            <el-input v-model="filters.operatorName" aria-label="操作者名称" placeholder="日志显示的完整名称" :maxlength="100" clearable />
          </el-form-item>
          <el-form-item label="操作者 ID">
            <el-input v-model="filters.operatorId" aria-label="操作者 ID" inputmode="numeric" placeholder="输入 ID" :maxlength="19" clearable />
          </el-form-item>
          <el-form-item label="模块">
            <el-input v-model="filters.module" aria-label="日志模块" placeholder="例如 USER" :maxlength="64" clearable />
          </el-form-item>
          <el-form-item label="动作">
            <el-input v-model="filters.action" aria-label="日志动作" placeholder="例如 SET_STATUS" :maxlength="64" clearable />
          </el-form-item>
          <el-form-item label="结果">
            <el-select v-model="filters.result" aria-label="操作结果" placeholder="全部结果" clearable>
              <el-option label="成功" value="SUCCESS" /><el-option label="失败" value="FAILURE" />
            </el-select>
          </el-form-item>
          <el-form-item label="开始时间">
            <el-date-picker v-model="filters.from" type="datetime" aria-label="日志开始时间" placeholder="不限" />
          </el-form-item>
          <el-form-item label="结束时间">
            <el-date-picker v-model="filters.to" type="datetime" aria-label="日志结束时间" placeholder="不限" />
          </el-form-item>
        </div>
        <div class="admin-filter-actions">
          <el-button type="primary" :icon="Search" native-type="submit" :loading="busy">查询</el-button>
          <el-button @click="reset">重置</el-button>
          <el-button :icon="Refresh" @click="load()">刷新</el-button>
        </div>
      </el-form>
    </el-card>

    <el-card shadow="never" class="admin-panel">
      <el-table :data="records" row-key="id" border stripe :empty-text="busy ? '正在加载日志…' : '没有符合条件的日志'">
        <el-table-column label="时间" width="180">
          <template #default="{ row }">{{ displayDate(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作者" min-width="140">
          <template #default="{ row }">{{ row.operatorName || (row.operatorId ? `用户 #${row.operatorId}` : '—') }}</template>
        </el-table-column>
        <el-table-column prop="module" label="模块" min-width="115" />
        <el-table-column prop="action" label="动作" min-width="155" />
        <el-table-column label="结果" width="90">
          <template #default="{ row }"><el-tag :type="row.result === 'SUCCESS' ? 'success' : 'danger'">{{ row.result === 'SUCCESS' ? '成功' : '失败' }}</el-tag></template>
        </el-table-column>
        <el-table-column prop="summary" label="摘要" min-width="220" show-overflow-tooltip />
        <!-- @vue-generic {OperationLog} -->
        <el-table-column label="详情" width="84">
          <template #default="{ row }"><el-button link type="primary" @click="selected = row">查看</el-button></template>
        </el-table-column>
      </el-table>
      <el-pagination class="page-pagination" :current-page="page" :page-size="size" :page-sizes="[10, 20, 50, 100]" :total="total" layout="total, sizes, prev, pager, next" @current-change="load" @size-change="resize" />
    </el-card>

    <el-dialog :model-value="Boolean(selected)" title="操作日志详情" width="640px" @update:model-value="selected = undefined">
      <el-descriptions v-if="selected" :column="1" border class="system-log-details">
        <el-descriptions-item label="时间">{{ displayDate(selected.createdAt) }}</el-descriptions-item>
        <el-descriptions-item label="操作者">{{ selected.operatorName || '—' }}<template v-if="selected.operatorId">（#{{ selected.operatorId }}）</template></el-descriptions-item>
        <el-descriptions-item label="模块和动作">{{ selected.module }} / {{ selected.action }}</el-descriptions-item>
        <el-descriptions-item label="结果">{{ selected.result === 'SUCCESS' ? '成功' : '失败' }}</el-descriptions-item>
        <el-descriptions-item label="操作对象">{{ [selected.targetType, selected.targetId].filter(value => value != null).join(' / ') || '—' }}</el-descriptions-item>
        <el-descriptions-item label="摘要">{{ selected.summary || '—' }}</el-descriptions-item>
        <el-descriptions-item label="错误码">{{ selected.errorCode || '—' }}</el-descriptions-item>
        <el-descriptions-item label="请求编号">{{ selected.requestId || '—' }}</el-descriptions-item>
        <el-descriptions-item label="IP 地址">{{ selected.ipAddress || '—' }}</el-descriptions-item>
      </el-descriptions>
    </el-dialog>
  </section>
</template>
