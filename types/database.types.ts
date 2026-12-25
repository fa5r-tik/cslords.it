export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type UserRole = 'student' | 'teacher' | 'admin'
export type CourseLevel = 'beginner' | 'intermediate' | 'advanced'
export type EnrollmentMode = 'Automatic' | 'Manual'
export type NotificationType = 'course' | 'grade' | 'assignment' | 'discussion'
export type AnnouncementCategory = 'Urgent' | 'Update' | 'Notice' | 'Event' | 'Exam'
export type AnnouncementPriority = 'Low' | 'Medium' | 'High'
export type AnnouncementStatus = 'Draft' | 'Published' | 'Archived'
export type UserAccountStatus = 'unverified' | 'verified' | 'suspended'
export type ChatRoomType = 'global' | 'level'

export type Database = {
  public: {
    Tables: {
      levels: {
        Row: {
          id: string
          name: string
          level_number: number
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          level_number: number
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          level_number?: number
          created_at?: string
        }
        Relationships: []
      }
      semesters: {
        Row: {
          id: string
          level_id: string
          name: string
          semester_number: number
          enrollment_mode: EnrollmentMode
          is_active: boolean
          created_at: string
        }
        Insert: {
          id?: string
          level_id: string
          name: string
          semester_number: number
          enrollment_mode?: EnrollmentMode
          is_active?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          level_id?: string
          name?: string
          semester_number?: number
          enrollment_mode?: EnrollmentMode
          is_active?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "semesters_level_id_fkey"
            columns: ["level_id"]
            isOneToOne: false
            referencedRelation: "levels"
            referencedColumns: ["id"]
          }
        ]
      }
      student_courses: {
        Row: {
          id: string
          student_id: string
          course_id: string
          progress: number
          created_at: string
        }
        Insert: {
          id?: string
          student_id: string
          course_id: string
          progress?: number
          created_at?: string
        }
        Update: {
          id?: string
          student_id?: string
          course_id?: string
          progress?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_courses_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_courses_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          }
        ]
      }
      profiles: {
        Row: {
          id: string
          email: string
          full_name: string | null
          avatar_url: string | null
          role: UserRole
          bio: string | null
          student_id: string | null
          level_id: string | null
          academic_year: number | null
          department: string | null
          semester: number | null
          account_status: UserAccountStatus | null
          created_at: string
        }
        Insert: {
          id: string
          email: string
          full_name?: string | null
          avatar_url?: string | null
          role?: UserRole
          bio?: string | null
          student_id?: string | null
          level_id?: string | null
          academic_year?: number | null
          department?: string | null
          semester?: number | null
          account_status?: UserAccountStatus | null
          created_at?: string
        }
        Update: {
          id?: string
          email?: string
          full_name?: string | null
          avatar_url?: string | null
          role?: UserRole
          bio?: string | null
          student_id?: string | null
          level_id?: string | null
          academic_year?: number | null
          department?: string | null
          semester?: number | null
          account_status?: UserAccountStatus | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_level_id_fkey"
            columns: ["level_id"]
            isOneToOne: false
            referencedRelation: "levels"
            referencedColumns: ["id"]
          }
        ]
      }
      student_schedule: {
        Row: {
          id: string
          student_id: string
          course_id: string
          day_of_week: string
          time_slot: string
          created_at: string
        }
        Insert: {
          id?: string
          student_id: string
          course_id: string
          day_of_week: string
          time_slot: string
          created_at?: string
        }
        Update: {
          id?: string
          student_id?: string
          course_id?: string
          day_of_week?: string
          time_slot?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_schedule_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_schedule_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      academic_rules: {
        Row: {
          id: string
          prefix: string
          level_id: string | null
          academic_year: number | null
          department: string | null
          semester: number | null
          is_enabled: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          prefix: string
          level_id?: string | null
          academic_year?: number | null
          department?: string | null
          semester?: number | null
          is_enabled?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          prefix?: string
          level_id?: string | null
          academic_year?: number | null
          department?: string | null
          semester?: number | null
          is_enabled?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "academic_rules_level_id_fkey"
            columns: ["level_id"]
            isOneToOne: false
            referencedRelation: "levels"
            referencedColumns: ["id"]
          }
        ]
      }
      courses: {
        Row: {
          id: string
          title: string
          name_ar: string | null
          code: string | null
          description: string | null
          thumbnail_url: string | null
          image_url: string | null
          teacher_id: string | null
          doctor_id: string | null
          semester_id: string | null
          category: string | null
          level: CourseLevel
          is_active: boolean
          department: string | null
          academic_year: number | null
          semester: number | null
          has_tutorial: boolean
          has_lab: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          title: string
          name_ar?: string | null
          code?: string | null
          description?: string | null
          thumbnail_url?: string | null
          image_url?: string | null
          teacher_id?: string | null
          doctor_id?: string | null
          semester_id?: string | null
          category?: string | null
          level?: CourseLevel
          is_active?: boolean
          department?: string | null
          academic_year?: number | null
          semester?: number | null
          has_tutorial?: boolean
          has_lab?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          title?: string
          name_ar?: string | null
          code?: string | null
          description?: string | null
          thumbnail_url?: string | null
          image_url?: string | null
          teacher_id?: string | null
          doctor_id?: string | null
          semester_id?: string | null
          category?: string | null
          level?: CourseLevel
          is_active?: boolean
          department?: string | null
          academic_year?: number | null
          semester?: number | null
          has_tutorial?: boolean
          has_lab?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      course_folders: {
        Row: {
          id: string
          course_id: string
          slug: string
          name: string
          name_ar: string | null
          order_index: number
          created_at: string
        }
        Insert: {
          id?: string
          course_id: string
          slug: string
          name: string
          name_ar?: string | null
          order_index?: number
          created_at?: string
        }
        Update: {
          id?: string
          course_id?: string
          slug?: string
          name?: string
          name_ar?: string | null
          order_index?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_folders_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          }
        ]
      }
      course_files: {
        Row: {
          id: string
          folder_id: string
          course_id: string
          name: string
          url: string
          download_url: string | null
          file_type: string
          description: string | null
          order_index: number
          created_at: string
        }
        Insert: {
          id?: string
          folder_id: string
          course_id: string
          name: string
          url: string
          download_url?: string | null
          file_type?: string
          description?: string | null
          order_index?: number
          created_at?: string
        }
        Update: {
          id?: string
          folder_id?: string
          course_id?: string
          name?: string
          url?: string
          download_url?: string | null
          file_type?: string
          description?: string | null
          order_index?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_files_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "course_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_files_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          }
        ]
      }
      course_week_files: {
        Row: {
          id: string
          course_id: string
          week_id: string
          file_id: string
          component_type: string
          order_index: number
          created_at: string
        }
        Insert: {
          id?: string
          course_id: string
          week_id: string
          file_id: string
          component_type?: string
          order_index?: number
          created_at?: string
        }
        Update: {
          id?: string
          course_id?: string
          week_id?: string
          file_id?: string
          component_type?: string
          order_index?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_week_files_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_week_files_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "course_weeks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_week_files_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "course_files"
            referencedColumns: ["id"]
          }
        ]
      }
      course_weeks: {
        Row: {
          id: string
          course_id: string
          title: string
          start_date: string | null
          end_date: string | null
          order_index: number
          is_active: boolean
          created_at: string
        }
        Insert: {
          id?: string
          course_id: string
          title: string
          start_date?: string | null
          end_date?: string | null
          order_index?: number
          is_active?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          course_id?: string
          title?: string
          start_date?: string | null
          end_date?: string | null
          order_index?: number
          is_active?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_weeks_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          }
        ]
      }
      lessons: {
        Row: {
          id: string
          course_id: string
          week_id: string | null
          title: string
          description: string | null
          content: string | null
          video_url: string | null
          order_index: number
          component_type: string
          created_at: string
        }
        Insert: {
          id?: string
          course_id: string
          week_id?: string | null
          title: string
          description?: string | null
          content?: string | null
          video_url?: string | null
          order_index?: number
          component_type?: string
          created_at?: string
        }
        Update: {
          id?: string
          course_id?: string
          week_id?: string | null
          title?: string
          description?: string | null
          content?: string | null
          video_url?: string | null
          order_index?: number
          component_type?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "course_weeks"
            referencedColumns: ["id"]
          }
        ]
      }
      enrollments: {
        Row: {
          id: string
          student_id: string
          course_id: string
          enrolled_at: string
          progress: number
        }
        Insert: {
          id?: string
          student_id: string
          course_id: string
          enrolled_at?: string
          progress?: number
        }
        Update: {
          id?: string
          student_id?: string
          course_id?: string
          enrolled_at?: string
          progress?: number
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      assignments: {
        Row: {
          id: string
          course_id: string
          week_id: string | null
          title: string
          description: string | null
          due_date: string | null
          max_score: number
          component_type: string
          created_at: string
        }
        Insert: {
          id?: string
          course_id: string
          week_id?: string | null
          title: string
          description?: string | null
          due_date?: string | null
          max_score?: number
          component_type?: string
          created_at?: string
        }
        Update: {
          id?: string
          course_id?: string
          week_id?: string | null
          title?: string
          description?: string | null
          due_date?: string | null
          max_score?: number
          component_type?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "course_weeks"
            referencedColumns: ["id"]
          }
        ]
      }
      submissions: {
        Row: {
          id: string
          assignment_id: string
          student_id: string
          file_url: string | null
          submitted_at: string
          grade: number | null
          feedback: string | null
        }
        Insert: {
          id?: string
          assignment_id: string
          student_id: string
          file_url?: string | null
          submitted_at?: string
          grade?: number | null
          feedback?: string | null
        }
        Update: {
          id?: string
          assignment_id?: string
          student_id?: string
          file_url?: string | null
          submitted_at?: string
          grade?: number | null
          feedback?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "submissions_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      grades: {
        Row: {
          id: string
          course_id: string
          student_id: string
          grade: number | null
          updated_at: string
        }
        Insert: {
          id?: string
          course_id: string
          student_id: string
          grade?: number | null
          updated_at?: string
        }
        Update: {
          id?: string
          course_id?: string
          student_id?: string
          grade?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "grades_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grades_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      notifications: {
        Row: {
          id: string
          user_id: string
          message: string
          type: NotificationType | null
          read: boolean
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          message: string
          type?: NotificationType | null
          read?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          message?: string
          type?: NotificationType | null
          read?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      discussions: {
        Row: {
          id: string
          course_id: string
          user_id: string | null
          title: string
          content: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          course_id: string
          user_id?: string | null
          title: string
          content?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          course_id?: string
          user_id?: string | null
          title?: string
          content?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "discussions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discussions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      discussion_replies: {
        Row: {
          id: string
          discussion_id: string
          user_id: string | null
          content: string
          created_at: string
        }
        Insert: {
          id?: string
          discussion_id: string
          user_id?: string | null
          content: string
          created_at?: string
        }
        Update: {
          id?: string
          discussion_id?: string
          user_id?: string | null
          content?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "discussion_replies_discussion_id_fkey"
            columns: ["discussion_id"]
            isOneToOne: false
            referencedRelation: "discussions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discussion_replies_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      announcements: {
        Row: {
          id: string
          title: string
          content: string
          category: AnnouncementCategory
          priority: AnnouncementPriority
          status: AnnouncementStatus
          image_url: string | null
          external_url: string | null
          pinned: boolean
          published_date: string | null
          created_at: string
          updated_at: string
          author_id: string | null
        }
        Insert: {
          id?: string
          title: string
          content: string
          category: AnnouncementCategory
          priority?: AnnouncementPriority
          status?: AnnouncementStatus
          image_url?: string | null
          external_url?: string | null
          pinned?: boolean
          published_date?: string | null
          created_at?: string
          updated_at?: string
          author_id?: string | null
        }
        Update: {
          id?: string
          title?: string
          content?: string
          category?: AnnouncementCategory
          priority?: AnnouncementPriority
          status?: AnnouncementStatus
          image_url?: string | null
          external_url?: string | null
          pinned?: boolean
          published_date?: string | null
          created_at?: string
          updated_at?: string
          author_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "announcements_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      chat_rooms: {
        Row: {
          id: string
          name: string
          type: ChatRoomType
          level_id: string | null
          description: string | null
          is_active: boolean
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          type: ChatRoomType
          level_id?: string | null
          description?: string | null
          is_active?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          type?: ChatRoomType
          level_id?: string | null
          description?: string | null
          is_active?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_rooms_level_id_fkey"
            columns: ["level_id"]
            isOneToOne: false
            referencedRelation: "levels"
            referencedColumns: ["id"]
          }
        ]
      }
      chat_messages: {
        Row: {
          id: string
          room_id: string
          user_id: string
          content: string
          is_deleted: boolean
          edited_at: string | null
          reply_to_message_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          room_id: string
          user_id: string
          content: string
          is_deleted?: boolean
          edited_at?: string | null
          reply_to_message_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          room_id?: string
          user_id?: string
          content?: string
          is_deleted?: boolean
          edited_at?: string | null
          reply_to_message_id?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "chat_rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      auto_enroll_student: {
        Args: {
          p_student_id: string
        }
        Returns: number
      }
    }
    Enums: {
      user_role: UserRole
      course_level: CourseLevel
      notification_type: NotificationType
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
